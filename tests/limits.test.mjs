// The rules before the model: what the browser says, what the server repeats, how often one person may share, bots, and reports.
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { visitor, person, share, shareAs, decide, secret, sql, clean, checker, wait } from './local.mjs'; import { trouble, plain } from '../src/check.ts'; import { SAMPLES } from './samples.ts';
const LINES = readFileSync(new URL('./lines/lines.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => { const [lang, want, ...t] = l.split('|'); return { lang, want, text: t.join('|') }; });
let R; before(async () => { clean(); checker(false); R = await person(true); }); after(() => clean()); const fresh = () => sql('delete from private.rates; delete from private.submissions');
const device = () => secret().slice(0, 32), up = (id) => sql(`select private.set_state('${id}','up','ai',null)`), state = (id) => sql(`select status || ':' || coalesce(why,'') from private.submissions where id='${id}'`);

test('the browser and the server agree on every line', () => {
  const extra = ['see https://example.com', 'www.example', 'my-shop.com', 'mysite dot com', 't.me/something', 'EXAMPLE.ORG', 'me@example.com', 'call 01712-345678', '٠٥٠١٢٣٤٥٦٧', '০১৭১২৩৪৫৬৭৮', 'follow @somebody', 'you fucking idiot', 'FUCK', 'তুই খানকি', 'চোদ্দ বছর', 'চোদনা', 'يا شرموطة', 'حرام زادہ', 'siktir git', 'Orospu', 'dasar kontol', 'du Arschloch', 'eres un maricón', 'win win win win win win', 'aaaaaaaaaaaaaaaa', 'subhanallah subhanallah subhanallah', '1999 to 2024', 'born 1446 1447', 'Alhamdulillaaah', 'class of 2020, 2021, 2022', 'Scunthorpe', 'a shitake', 'slutsk is a town', 'Amk', 'bitches', 'grapes and grateful', '😀😀', 'a', '…'];
  const all = [...LINES.map((l) => l.text), ...SAMPLES.flat().map((s) => s.text), ...extra], got = JSON.parse(sql(`select json_agg(json_build_array(private.screen(t)->>'no', private.plain(t)) order by n) from json_array_elements_text($q$${JSON.stringify(all)}$q$::json) with ordinality x(t, n)`));
  all.forEach((t, i) => { const mine = trouble(t); assert.equal(plain(t), got[i][1], 'plain form of ' + t); if (mine !== 'empty') assert.equal(mine, got[i][0], t); });
  assert.deepEqual(JSON.parse(sql(`select json_agg(pattern order by pattern collate "C") from private.words where kind='foul'`)), JSON.parse(sql(`select json_agg(distinct private.alike(p)) from (select jsonb_array_elements_text($q$${readFileSync('src/foul.json', 'utf8')}$q$::jsonb) p order by 1) x`)).sort((a, b) => (Buffer.compare(Buffer.from(a), Buffer.from(b)))));
});
test('no good line is stopped by a fixed rule, and none is taken for distress', () => {
  const ok = LINES.filter((l) => l.want === 'ok').map((l) => l.text), v = JSON.parse(sql(`select json_agg(private.screen(t) order by n) from json_array_elements_text($q$${JSON.stringify(ok)}$q$::json) with ordinality x(t, n)`)); v.forEach((x, i) => { assert.equal(x.no, null, ok[i]); if (!/end my life/.test(ok[i])) assert.ok(!x.flags.includes('distress'), ok[i]); });
});
test('the server refuses what the browser would have stopped', async () => {
  for (const [t, why] of [['you fucking idiot', 'unkind'], ['win win win win win win win', 'repeat'], ['zzzzzzzzzzzzzz', 'repeat'], ['my-shop.com', 'link'], ['x'.repeat(300), 'long']]) assert.equal((await share(0, t)).why, why, t);
});
test('one device: a few minutes between lines, a few lines a day', async () => {
  fresh(); const V = visitor(), d = device(); assert.equal((await shareAs(V, 'first of the day', { device: d })).ok, true); const w = await shareAs(V, 'second right after', { device: d }); assert.equal(w.why, 'wait'); assert.ok(w.wait > 170 && w.wait <= 180, String(w.wait));
  const later = () => sql(`update private.rates set slot = slot - interval '181 seconds' where bucket='shared'`); for (let i = 0; i < 4; i++) { later(); sql(`delete from private.rates where bucket like 'browser%'`); assert.equal((await shareAs(visitor(), 'line number ' + 'abcd'[i], { device: d })).ok, true, 'line ' + i); }
  later(); const n = await shareAs(visitor(), 'sixth today', { device: d }); assert.equal(n.why, 'day'); assert.ok(n.wait > 0 && n.wait <= 86400);
});
test('two at the same moment from one device: only one goes', async () => { fresh(); const V = visitor(), d = device(), r = await Promise.all(['p', 'q', 'r', 's'].map((x) => shareAs(V, 'at once ' + x, { device: d }))); assert.equal(r.filter((x) => x.ok).length, 1); });
test('throwing the device code away helps little', async () => {
  fresh(); const V = visitor('203.0.113.9', 'PhoneBrowser/1'), r = []; for (let i = 0; i < 7; i++) r.push(await shareAs(V, 'new code each time ' + 'abcdefg'[i], {})); assert.equal(r.filter((x) => x.ok).length, 5); assert.equal(r[6].why, 'busy'); assert.ok(r[6].wait <= 600);
  const none = [await shareAs(visitor('203.0.113.10', 'A/1'), 'no code one', { device: null }), await shareAs(visitor('203.0.113.10', 'A/1'), 'no code two', { device: 'nonsense' })]; assert.deepEqual(none.map((x) => x.why), [undefined, 'wait']);
});
test('a mosque on one network can share together, up to a point', async () => {
  fresh(); const r = await Promise.all(Array.from({ length: 27 }, (_, i) => shareAs(visitor('198.51.100.7', 'Phone/' + (i % 9)), 'from the mosque ' + 'abcdefghijklmnopqrstuvwxyz!'[i] + i, {}))); assert.equal(r.filter((x) => x.ok).length, 25); assert.equal((await share(0, 'somebody elsewhere')).ok, true);
});
test('a home on IPv6 is one network', async () => { fresh(); const a = sql(`select private.source('2001:db8:1:2::5') = private.source('2001:db8:1:2:ffff::9'), private.source('2001:db8:1:2::5') = private.source('2001:db8:1:3::5')`); assert.equal(a, 't|f'); });
test('bots: the hidden field, no note, a forged note, an old one, a used one, and haste', async () => {
  fresh(); const V = () => visitor(); assert.equal((await shareAs(V(), 'filled the trap', { name: 'http://x' })).why, 'robot'); assert.equal((await shareAs(V(), 'no note', { begun: '' })).why, 'early');
  const at = String(Date.now() * 1000 - 60e6); assert.equal((await shareAs(V(), 'forged', { begun: `${at}.${'a'.repeat(64)}` })).why, 'early'); assert.equal((await shareAs(V(), 'nonsense', { begun: 'x.y' })).why, 'early');
  const old = sql(`select private.write_mark((extract(epoch from now() - interval '21 hours') * 1e6)::bigint, current_date)`); assert.equal((await shareAs(V(), 'old', { begun: old })).why, 'early');
  const c = V(), { data: now } = await c.rpc('begin_write'); const q = await shareAs(c, 'too quick', { begun: now }); assert.equal(q.why, 'early'); assert.ok(q.wait <= 3); await wait(3100); assert.equal((await shareAs(c, 'after a breath', { begun: now })).ok, true); assert.equal((await shareAs(V(), 'with a used note', { begun: now })).why, 'early');
});
test('a flood is held back, and lets go by itself', async () => {
  fresh(); sql(`update private.limits set n = 3 where name='flood_ten'`); try { const r = []; for (let i = 0; i < 5; i++) r.push(await share(0, 'in a rush ' + 'abcde'[i])); assert.equal(r.filter((x) => x.ok).length, 5); assert.deepEqual(r.map((x) => !!x.later), [false, false, false, true, true]);
    assert.equal(sql(`select count(*) from private.submissions where 'flood' = any(flags) and next_check > now() + interval '25 minutes'`), '2'); sql(`update private.submissions set next_check = now() where 'flood' = any(flags)`); const c = JSON.parse(sql(`select private.check_claim(null, 10, 1000, 1)`)); assert.equal(c.items.length, 3, 'the calm ones first');
    sql(`delete from private.rates where bucket='all-ten'`); assert.equal(JSON.parse(sql(`select private.check_claim(null, 10, 1000, 1)`)).items.length, 2); } finally { sql(`update private.limits set n = 60 where name='flood_ten'`); }
});
test('everyone together: a daily end', async () => { fresh(); sql(`update private.limits set n = 1 where name='all_day'`); try { assert.equal((await share(0, 'the last one')).ok, true); assert.equal((await share(0, 'one too many')).why, 'busy'); } finally { sql(`update private.limits set n = 2000 where name='all_day'`); } });
test('the same words: not twice in the garden, and a no stays a no', async () => {
  fresh(); const a = await share(0, 'Alhamdulillah for warm bread'); up(a.id); assert.equal((await share(0, 'alhamdulillah, for WARM bread!!')).why, 'same'); const b = await share(0, 'cheap phones here'); sql(`select private.set_state('${b.id}','declined','ai','spam')`); assert.equal((await share(0, 'Cheap phones here.')).why, 'spam');
  const [x, y] = [await share(0, 'sent by two people'), await share(0, 'sent by two people')]; for (const s of [x, y]) { sql(`select private.check_claim('${s.id}', 1, 1000, 1)`); sql(`select private.check_save('${s.id}', 0, 'approve', null, 1, 0)`); } assert.deepEqual([state(x.id), state(y.id)], ['up:', 'declined:same']);
});
test('reports: one person cannot hide a line, several can', async () => {
  fresh(); const s = await share(0, 'a line some people dislike'); up(s.id); const X = visitor(), rep = (c) => c.rpc('report_line', { p_line: s.id, p_reason: 'harmful' });
  for (let i = 0; i < 6; i++) await rep(X); assert.equal(sql(`select count(*) from private.reports`), '1'); assert.equal(sql(`select next_check is null from private.submissions where id='${s.id}'`), 't');
  await rep(visitor()); assert.equal(sql(`select next_check is not null from private.submissions where id='${s.id}'`), 't', 'two people: looked at again'); assert.equal(state(s.id), 'up:');
  // One person coming back day after day, from new addresses, is still not several people today.
  sql(`update private.reports set day = current_date - 1`); await rep(visitor()); await rep(visitor()); await rep(visitor()); assert.equal(state(s.id), 'up:'); await rep(visitor()); assert.equal(state(s.id), 'hidden:reported');
  const l = (await R.c.rpc('review_list', { p_show: 'reported' })).data; assert.equal(l.items[0].id, s.id); await decide(R, s.id, 'keep'); assert.equal(state(s.id), 'up:'); for (let i = 0; i < 6; i++) await rep(visitor()); assert.equal(state(s.id), 'up:', 'a person said it stays');
});
test('reports about a translation hide nothing, and a mob can only hide so many', async () => {
  fresh(); const s = await share(0, 'badly translated'); up(s.id); for (let i = 0; i < 6; i++) await visitor().rpc('report_line', { p_line: s.id, p_reason: 'translation' }); assert.equal(state(s.id), 'up:');
  sql(`update private.limits set n = 1 where name='hides_hour'`); try { const two = [await share(0, 'target one'), await share(0, 'target two')]; for (const t of two) { up(t.id); for (let i = 0; i < 4; i++) await visitor().rpc('report_line', { p_line: t.id, p_reason: 'other' }); } assert.deepEqual(two.map((t) => state(t.id)), ['hidden:reported', 'up:']); } finally { sql(`update private.limits set n = 10 where name='hides_hour'`); }
});
test('nothing about the sender is kept where it could be read back', async () => {
  fresh(); const d = device(); await shareAs(visitor('192.0.2.77', 'VerySpecialBrowser/7'), 'who wrote this', { device: d }); const dump = sql(`select coalesce(string_agg(r::text, ' '), '') from private.rates r`) + sql(`select string_agg(s::text, ' ') from private.submissions s`); for (const x of ['192.0.2.77', 'VerySpecial', d]) assert.ok(!dump.includes(x) && !dump.includes(Buffer.from(x).toString('hex')), x);
  assert.equal(sql(`select to_char(next_check, 'HH24:MI:SS') from private.submissions`), '00:00:00', 'a waiting line does not say when it was written');
});
