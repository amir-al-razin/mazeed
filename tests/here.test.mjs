// How many are here: counted, never recorded, and no way to speak.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { visitor, sql, wait, URL_, KEY } from './local.mjs'; import { build } from 'vite';
const out = await build({ configFile: false, logLevel: 'silent', build: { write: false, lib: { entry: new URL('../src/here.ts', import.meta.url).pathname, formats: ['es'] } } }), { words } = await import('data:text/javascript,' + encodeURIComponent([out].flat()[0].output[0].code));
const join = async (key, topic = 'here') => { const c = visitor(), heard = [], ch = c.channel(topic, { config: { private: true, presence: { key } } }); ch.on('presence', { event: 'sync' }, () => {}).on('broadcast', { event: '*' }, (m) => heard.push(m)); await new Promise((r, j) => ch.subscribe((s, e) => (s === 'SUBSCRIBED' ? r() : s !== 'CLOSED' && j(e ?? new Error(s))))); const said = await ch.track({}); return { ch, heard, said, n: () => Object.keys(ch.presenceState()).length, state: () => ch.presenceState(), end: () => c.removeAllChannels() }; };
test('each device counts once, however many pages it has open, and leaving is noticed', async () => {
  const a = await join('a1'), b = await join('b1'), b2 = await join('b1'); await wait(1200); assert.equal(a.n(), 2); const c = await join('c1'); await wait(900); assert.deepEqual([a.n(), b.n(), c.n()], [3, 3, 3]);
  for (const p of Object.values(a.state()).flat()) assert.deepEqual(Object.keys(p), ['presence_ref'], 'nothing is said beyond being here');
  await b2.end(); await wait(900); assert.equal(a.n(), 3, 'one page closed, the other still open'); await b.end(); await wait(900); assert.equal(a.n(), 2); await c.end(); await wait(900); assert.equal(a.n(), 1); await a.end();
});
test('nothing about it is written down', async () => { const a = await join('a2'); await wait(800); assert.equal(sql(`select count(*) from realtime.messages where topic = 'here'`), '0'); await a.end(); });
test('nobody can send words there, and presence is open nowhere else', async () => {
  const a = await join('a3'), b = await join('b3'); await b.ch.send({ type: 'broadcast', event: 'new', payload: { text: 'forged' } }); await fetch(`${URL_}/realtime/v1/api/broadcast`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ topic: 'here', event: 'new', payload: { text: 'forged' }, private: true }] }) }); await wait(1000); assert.equal(a.heard.length, 0);
  const g = await join('g1', 'garden').catch(() => null), h = await join('g2', 'garden').catch(() => null); await wait(900); for (const x of [g, h]) { if (x) { assert.equal(x.n(), 0); await x.end(); } } await a.end(); await b.end();
});
test('it is said properly in every language', () => {
  const t = (n, l) => words(n, l).join(''); assert.equal(t(3), '3 people here now', 'shown in English, like the buttons'); assert.equal(t(3, 'en'), '3 people here now'); assert.equal(t(2, 'ar'), 'شخصان هنا الآن'); assert.match(t(3, 'ar'), /أشخاص/); assert.match(t(12, 'ar'), /شخصًا/); assert.match(t(100, 'ar'), /شخص هنا/); assert.equal(t(3, 'bn'), 'এখন এখানে ৩ জন আছেন');
  for (const l of ['en', 'ar', 'bn', 'ur', 'tr', 'id', 'ms', 'fr', 'es', 'de']) for (const n of [2, 3, 12, 100, 1234]) assert.ok(t(n, l).length > 5 && !/undefined|\{n\}/.test(t(n, l)), l + n); assert.equal(t(3, 'zz'), t(3, 'en'));
  for (const l of ['en', 'ar', 'bn', 'ur', 'tr', 'id', 'ms', 'fr', 'es', 'de']) for (const n of [2, 3, 12, 1234]) { const b = words(n, l, true).join(''); assert.ok(b.length > 3 && b.length <= t(n, l).length && !/undefined|\{n\}/.test(b), l + n); }
});
