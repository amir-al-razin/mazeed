// Real time: what is announced, to whom, and catching up after having been away.
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto'; import { visitor, person, share, decide, sql, clean, checker, wait } from './local.mjs';
const topic = (key) => { const h = (b) => createHash('sha256').update(b).digest(); return 'line:' + h(h(key)).toString('hex'); };
const listen = async (name, events) => { const c = visitor(), got = [], ch = c.channel(name, { config: { private: true } }); for (const e of events) ch.on('broadcast', { event: e }, (m) => got.push({ e, ...m.payload })); await new Promise((r, j) => ch.subscribe((x, e) => (x === 'SUBSCRIBED' ? r() : x !== 'CLOSED' && j(e ?? new Error(x))))); return { got, end: () => c.removeAllChannels() }; };
const since = async (n) => (await visitor().rpc('news_since', { p_after: n })).data, settled = () => sql(`update private.news set at = now() - interval '1 minute'`);
let R; before(async () => { clean(); checker(false); sql('delete from private.news'); R = await person(true); }); after(() => { clean(); sql('delete from private.news'); });

test('held, declined and distressed lines are never announced to anybody', async () => {
  const G = await listen('garden', ['*']), { mark } = await since(null), a = await share(0, 'one that waits'), b = await share(0, 'one that is turned down'), c = await share(0, 'i want to die but the tea was warm');
  await decide(R, b.id, 'declined'); await decide(R, c.id, 'waiting'); sql(`update private.submissions set held = true, why = 'unsure' where id = '${a.id}'`); await wait(1200);
  assert.deepEqual(G.got, []); const n = await since(mark); assert.deepEqual([n.lines, n.gone, n.reminded], [[], [], []]); assert.equal(sql('select count(*) from private.news'), '0'); await G.end();
});
test('the writer is told to look, without words or outcome, and nobody else hears it', async () => {
  const s = await share(0, 'a line its writer waits for'), W = await listen(topic(s.key), ['*']), other = await listen(topic('f'.repeat(64)), ['*']), G = await listen('garden', ['*']); await decide(R, s.id, 'declined'); await wait(1200);
  assert.equal(W.got.length, 1); assert.deepEqual(Object.keys(W.got[0]).sort(), ['e', 'id']); assert.notEqual(W.got[0].id, s.id); assert.deepEqual([other.got, G.got], [[], []]); await W.end(); await other.end(); await G.end();
});
test('no other place can be listened to', async () => { for (const t of ['line:' + 'a'.repeat(63), 'line:*', 'review', 'garden2']) await assert.rejects(listen(t, ['*']), t); });
test('after being away: exactly what came, what left, and what reminded someone', async () => {
  const gone = await share(0, 'here before and then taken back'), stays = await share(0, 'here all along'); await decide(R, gone.id, 'up'); await decide(R, stays.id, 'up'); settled(); const { mark } = await since(null);
  assert.deepEqual((await since(mark)).lines, []); const came = await share(0, 'came while they slept'), brief = await share(0, 'came and left while they slept'), held = await share(0, 'nobody decided this one'); await decide(R, came.id, 'up'); await decide(R, brief.id, 'up'); await decide(R, brief.id, 'hidden');
  await visitor().rpc('take_back', { p_key: gone.key }); await visitor().rpc('remind', { p_line: stays.id }); const n = await since(mark);
  assert.deepEqual(n.lines.map((l) => l.text), ['came while they slept']); assert.deepEqual(Object.keys(n.lines[0]).sort(), ['day', 'id', 'lang', 'parent', 'place', 'reminded', 'text']); assert.deepEqual(n.gone.sort(), [brief.id, gone.id].sort()); assert.deepEqual(n.reminded, [stays.id]); assert.ok(!JSON.stringify(n).includes(held.id));
  assert.equal(n.mark, mark, 'the mark stays behind what is only just written'); settled(); const later = await since(mark); assert.ok(later.mark > mark); assert.deepEqual((await since(later.mark)).lines, []);
});
test('a mark that is too old, or made up, gets a new one and nothing else', async () => { sql(`delete from private.news where n < (select max(n) from private.news)`); for (const m of [0, 1e12]) { const n = await since(m); assert.equal(n.old, true); assert.equal(n.lines, undefined); assert.ok(n.mark >= 0); } sql('delete from private.news'); const { mark } = await since(null); assert.equal((await since(mark)).old, undefined); });
test('the notes hold no words and are gone after a day', async () => { const s = await share(0, 'noted and forgotten'); await decide(R, s.id, 'up'); assert.equal(sql(`select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema='private' and table_name='news'`), 'at,event,line_id,n'); sql(`update private.news set at = now() - interval '25 hours'; select private.tidy()`); assert.equal(sql('select count(*) from private.news'), '0'); });
