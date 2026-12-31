// Who can do what: a visitor, an author, a signed-in person, another signed-in person, and the reviewer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { visitor, person, share, decide, secret, sql, clean, checker, wait, URL_, KEY } from './local.mjs';
let V, A, B, R; const denied = (r, what) => assert.ok(r.error && /42501|PGRST(106|202|205)/.test(r.error.code), `${what}: expected to be refused, got ${JSON.stringify(r.error ?? r.data)}`);
before(async () => { clean(); checker(false); V = visitor(); [A, B, R] = await Promise.all([person(), person(), person(true)]);
  // Realtime wakes on its first listener, and may miss what is said in its first second. The app looks again for that reason.
  const L = visitor(); await new Promise((r) => L.channel('garden', { config: { private: true } }).subscribe((x) => x === 'SUBSCRIBED' && r())); await wait(2500); await L.removeAllChannels(); });
after(() => clean());

test('a new shared line is held: nobody can read it until it is approved', async () => {
  const s = await share(V, 'alhamdulillah for a held line'); assert.equal(s.ok, true); assert.equal(s.status, 'waiting');
  for (const who of [V, A.c, R.c]) assert.equal((await who.from('lines').select('*').eq('id', s.id)).data.length, 0);
  await decide(R, s.id, 'up'); const { data } = await V.from('lines').select('*').eq('id', s.id); assert.equal(data.length, 1);
  assert.deepEqual(Object.keys(data[0]).sort(), ['day', 'id', 'lang', 'parent', 'place', 'reminded', 'text']);
});
test('nobody writes to the public tables directly, not even signed in or reviewing', async () => {
  const s = await share(V, 'a line nobody may change'); await decide(R, s.id, 'up');
  for (const [n, c] of [['visitor', V], ['person', A.c], ['reviewer', R.c]]) {
    denied(await c.from('lines').insert({ id: crypto.randomUUID(), text: 'x', lang: 'en' }), n + ' insert'); denied(await c.from('lines').update({ text: 'changed' }).eq('id', s.id), n + ' update'); denied(await c.from('lines').delete().eq('id', s.id), n + ' delete');
    denied(await c.from('translations').insert({ line_id: s.id, lang: 'en', text: 'x', provider: 'x' }), n + ' translation'); denied(await c.from('translations').delete().eq('line_id', s.id), n + ' translation delete');
  }
});
test('the private tables cannot be reached at all', async () => {
  for (const c of [V, A.c, R.c]) { for (const t of ['submissions', 'reports', 'rates', 'salts', 'reviewers', 'words', 'errors', 'translation_use', 'limits', 'settings', 'check_use', 'check_health']) { denied(await c.schema('private').from(t).select('*'), t); denied(await c.from(t).select('*'), t); } denied(await c.schema('private').rpc('is_reviewer'), 'private function'); }
});
test('only the reviewer can review, and only the server can translate', async () => {
  const s = await share(V, 'something waiting for review');
  for (const c of [V, A.c]) { denied(await c.rpc('review_list', { p_show: 'waiting' }), 'list'); denied(await c.rpc('review_decide', { p_id: s.id, p_do: 'up' }), 'decide'); denied(await c.rpc('review_problems'), 'problems'); }
  for (const c of [V, A.c, R.c]) { denied(await c.rpc('translation_begin', { p_line: s.id, p_lang: 'en', p_ip: 'x', p_month_limit: 1 }), 'begin'); denied(await c.rpc('translation_save', { p_line: s.id, p_lang: 'en', p_text: 'x', p_provider: 'x' }), 'save'); }
  for (const c of [V, A.c, R.c]) { denied(await c.rpc('check_claim', { p_first: null, p_max: 5, p_calls: 100, p_cost: 1 }), 'claim'); denied(await c.rpc('check_save', { p_id: s.id, p_redo: 0, p_verdict: 'approve', p_why: null, p_calls: 1, p_cost: 0 }), 'verdict'); denied(await c.rpc('check_note', { p_state: 'on' }), 'note'); }
  denied(await V.rpc('forget_me'), 'forget'); const l = await R.c.rpc('review_list', { p_show: 'waiting' }); assert.ok(l.data.items.some((i) => i.id === s.id));
  assert.ok(!JSON.stringify(l.data).match(/key|hash|source/), 'the reviewer sees no trace of who wrote it');
});
test('nobody can make themselves a reviewer', async () => {
  await A.c.auth.updateUser({ data: { reviewer: true, role: 'service_role' } }); await A.c.auth.refreshSession(); denied(await A.c.rpc('review_list', { p_show: 'waiting' }), 'after changing own details');
});
test('the author, and only the holder of the key, can follow a line and take it back', async () => {
  const s = await share(V, 'a line its author will take back'); await decide(R, s.id, 'up'); const st = async (k) => (await visitor().rpc('line_status', { p_key: k })).data;
  assert.equal((await st(s.key)).status, 'up'); assert.equal((await st(secret())).status, 'unknown'); await visitor().rpc('take_back', { p_key: secret() }); await visitor().rpc('take_back', { p_key: s.id }); assert.equal((await st(s.key)).status, 'up');
  await V.rpc('take_back', { p_key: s.key }); assert.equal((await st(s.key)).status, 'unknown'); assert.equal((await V.from('lines').select('id').eq('id', s.id)).data.length, 0); assert.equal(sql(`select count(*) from private.submissions where id='${s.id}'`), '0', 'nothing is kept');
});
test('approve, hide later, bring back, decline', async () => {
  const s = await share(V, 'a line with a long history'), here = async () => (await V.from('lines').select('id').eq('id', s.id)).data.length;
  await decide(R, s.id, 'up'); assert.equal(await here(), 1); await decide(R, s.id, 'hidden'); assert.equal(await here(), 0); await decide(R, s.id, 'up'); assert.equal(await here(), 1); await decide(R, s.id, 'waiting'); assert.equal(await here(), 0); await decide(R, s.id, 'declined', null); assert.equal(await here(), 0);
  assert.equal((await V.rpc('line_status', { p_key: s.key })).data.status, 'declined');
});
test('a private garden belongs to one person', async () => {
  const row = { id: 'e1', text: 'something private', lang: 'en', date: 1, species: 'k1', hue: 1, seed: 1 };
  assert.equal((await A.c.from('garden').insert(row)).error, null); assert.equal((await A.c.from('garden').select('*')).data.length, 1);
  assert.equal((await B.c.from('garden').select('*')).data.length, 0); assert.equal((await R.c.from('garden').select('*')).data.length, 0, 'not even the reviewer'); denied(await V.from('garden').select('*'), 'visitor');
  denied(await B.c.from('garden').insert({ ...row, user_id: A.id, id: 'planted' }), 'writing into another garden'); assert.equal((await B.c.from('garden').update({ text: 'stolen' }).eq('id', 'e1').select()).data.length, 0); assert.equal((await B.c.from('garden').delete().eq('id', 'e1').select()).data.length, 0);
  denied(await A.c.from('garden').update({ user_id: B.id }).eq('id', 'e1'), 'giving a row away'); assert.equal((await A.c.from('garden').select('text')).data[0].text, 'something private');
  await A.c.from('garden').update({ gone: true }).eq('id', 'e1'); assert.equal((await A.c.from('garden').select('text')).data[0].text, '', 'removed words are really removed');
});
test('a person can remove their account and everything in it', async () => {
  const C = await person(); await C.c.from('garden').insert({ id: 'x', text: 'gone soon', lang: 'en', date: 1, species: 'k', hue: 0, seed: 0 }); assert.equal((await C.c.rpc('forget_me')).data.ok, true); assert.equal(sql(`select count(*) from public.garden where user_id='${C.id}'`), '0'); assert.equal(sql(`select count(*) from auth.users where id='${C.id}'`), '0');
});
test('nobody can open an account with an email address, only with Google', async () => {
  const r = await visitor().auth.signUp({ email: 'someone@test.invalid', password: secret() }); assert.ok(r.error, 'refused'); assert.equal(sql(`select count(*) from auth.users where email='someone@test.invalid'`), '0');
  const o = await visitor().auth.signInWithOtp({ email: 'someone@test.invalid' }); assert.ok(o.error);
});
test('two lines from one person cannot be told apart from two people’s', async () => {
  const a = await share(V, 'first of two from one hand'), b = await share(V, 'second of two from one hand'); for (const s of [a, b]) await decide(R, s.id, 'up');
  const row = sql(`select row_to_json(s) from private.submissions s where id in ('${a.id}','${b.id}')`).split('\n').map((x) => JSON.parse(x)), same = Object.keys(row[0]).filter((k) => JSON.stringify(row[0][k]) === JSON.stringify(row[1][k]));
  assert.deepEqual(same.sort(), ['bad', 'created_on', 'decided_by', 'decided_on', 'flags', 'held', 'kept', 'lang', 'next_check', 'parent', 'redo', 'reply', 'status', 'tries', 'why'], 'only the day, language and state are alike');
  assert.equal(sql(`select count(*) from information_schema.columns where table_schema='private' and table_name in ('submissions','reports') and column_name ~ 'ip|source|user|device'`), '0');
});
test('me too works across people and never becomes a number', async () => {
  const s = await share(V, 'a line that will remind someone'); await decide(R, s.id, 'up'); const got = []; const L = visitor(), ch = L.channel('garden', { config: { private: true } }).on('broadcast', { event: 'reminded' }, (m) => got.push(m.payload)); await new Promise((r, j) => ch.subscribe((x, e) => (x === 'SUBSCRIBED' ? r() : x !== 'CLOSED' && j(e ?? new Error(x)))));
  for (let i = 0; i < 5; i++) assert.equal((await visitor().rpc('remind', { p_line: s.id })).data.ok, true); await wait(1200);
  assert.equal(got.length, 1, 'five people, one quiet signal'); assert.equal((await V.from('lines').select('reminded').eq('id', s.id)).data[0].reminded, true); assert.equal((await V.rpc('line_status', { p_key: s.key })).data.reminded, true); await L.removeAllChannels();
});
test('an approved line arrives live, a hidden one leaves live, and visitors cannot speak on the channel', async () => {
  const L = visitor(), got = [], ch = L.channel('garden', { config: { private: true } }); for (const e of ['new', 'gone']) ch.on('broadcast', { event: e }, (m) => got.push([e, m.payload])); await new Promise((r, j) => ch.subscribe((x, e) => (x === 'SUBSCRIBED' ? r() : x !== 'CLOSED' && j(e ?? new Error(x)))));
  const s = await share(V, 'a line that arrives live'); await wait(700); assert.equal(got.length, 0, 'a waiting line is never announced');
  await decide(R, s.id, 'up'); await wait(900); assert.equal(got[0][0], 'new'); assert.equal(got[0][1].text, 'a line that arrives live'); await decide(R, s.id, 'hidden'); await wait(900); assert.deepEqual(got[1], ['gone', { ...got[1][1], id: s.id }]);
  const F = visitor(), f = F.channel('garden', { config: { private: true } }); await new Promise((r) => f.subscribe((x) => x === 'SUBSCRIBED' && r())); await f.send({ type: 'broadcast', event: 'new', payload: { id: 'fake', text: 'a forged line' } });
  await fetch(`${URL_}/realtime/v1/api/broadcast`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ topic: 'garden', event: 'new', payload: { text: 'forged over http' }, private: true }] }) });
  await fetch(`${URL_}/realtime/v1/api/broadcast`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ topic: 'garden', event: 'new', payload: { text: 'forged as public' }, private: false }] }) }); await wait(1200);
  assert.equal(got.filter((g) => /forged/.test(JSON.stringify(g))).length, 0, 'forged lines reach nobody'); await L.removeAllChannels(); await F.removeAllChannels();
});
test('every table has row level security', () => { assert.equal(sql(`select string_agg(relname, ',') from pg_class c join pg_namespace n on n.oid=c.relnamespace where nspname in ('public','private') and relkind in ('r','p') and not relrowsecurity`), ''); });
test('the only doors a visitor has are the ones meant for visitors', () => {
  assert.equal(sql(`select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public' and has_function_privilege('anon', p.oid, 'execute')`), 'begin_write,line_status,log_error,news_since,remind,report_line,submit_line,take_back');
  assert.equal(sql(`select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='private' and has_function_privilege('anon', p.oid, 'execute')`), 'begin_write,line_status,log_error,news_since,remind,report_line,submit_line,take_back');
});
