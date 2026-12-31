/**
 * Stands in for OpenRouter while testing. It knows the labelled lines, and otherwise goes by a word in the line.
 *   node tests/standin.mjs      listens on 55394. POST /mode {"mode":"ok|silent|slow|garbage|disagree|cut|401|402|403|429|500|moderated|first-down"} changes how it behaves.
 */
import { createServer } from 'node:http'; import { readFileSync } from 'node:fs';
const known = new Map(readFileSync(new URL('./lines/lines.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => { const [, w, ...t] = l.split('|'); return [t.join('|'), w.split('/')[0]]; }));
let mode = 'ok', seen = [], first = '';
const answer = (reason) => JSON.stringify({ reason: reason === 'ok' ? 'fine' : reason, verdict: reason === 'ok' ? 'approve' : reason === 'distress' || reason === 'unsure' ? 'hold' : 'decline' });
const body = async (q) => { let s = ''; for await (const c of q) s += c; return s; };
createServer(async (q, r) => {
  const b = await body(q), out = (code, o) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(typeof o === 'string' ? o : JSON.stringify(o)); };
  if (q.url === '/mode') { ({ mode } = JSON.parse(b)); seen = []; first = ''; return out(200, { mode }); } if (q.url === '/seen') return out(200, seen);
  if (q.url !== '/api/v1/chat/completions') return out(404, {}); const d = JSON.parse(b), line = JSON.parse(d.messages[1].content).line; seen.push({ body: d, key: q.headers.authorization, headers: Object.keys(q.headers) }); first ||= d.model;
  const good = (content, finish = 'stop') => out(200, { choices: [{ finish_reason: finish, message: { role: 'assistant', content } }], usage: { prompt_tokens: 900, completion_tokens: 80, cost: 0.00013 } });
  if (/^\d+$/.test(mode)) return out(Number(mode), { error: { code: Number(mode), message: 'stand-in' } }); if (mode === 'moderated') return out(403, { error: { code: 403, message: 'flagged', metadata: { reasons: ['x'], flagged_input: line.slice(0, 5) } } });
  if (mode === 'silent') return setTimeout(() => r.destroy(), 30000); if (mode === 'garbage') return good('Sure! I approve this lovely line.'); if (mode === 'disagree') return good('{"reason":"spam","verdict":"approve"}'); if (mode === 'cut') return good('{"reason":"fine","verdict":"approve"}', 'length'); if (mode === 'first-down' && d.model === first) return out(500, {});
  setTimeout(() => good(answer(known.get(line) ?? /\((\w+)\)\s*$/.exec(line)?.[1] ?? 'ok')), mode === 'slow' ? 5000 : 500);
}).listen(55394, '0.0.0.0', () => console.log('stand-in on 55394'));
