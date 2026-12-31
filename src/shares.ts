/**
 * What this device remembers about the lines it shared. Each has its own secret key, the only proof that a line is yours.
 * Keys stay here: they are never synced, so not even your own account can be tied to a public line through them.
 */
import { load, type Entry } from './store';
import * as server from './server';
import { WHY } from './check';
export interface Share { key: string; line?: string; state: 'sending' | server.Status; parent?: string; reminded?: boolean; reply?: string; care?: boolean; why?: string; held?: boolean; slow?: boolean }
const KEY = 'mazeed.shares.v1', GONE = 'mazeed.takeback.v1';
const get = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') ?? d; } catch { return d; } }, set = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* kept for this visit only */ } };
let all: Record<string, Share> = get(KEY, {}), back: string[] = get(GONE, []);
const keep = (id: string, s: Partial<Share>) => { all[id] = { ...all[id], ...s } as Share; set(KEY, all); };
export const shareOf = (id: string): Share | undefined => all[id];
export const mineOnServer = (line: string) => Object.values(all).some((s) => s.line === line);
/** The key of a line of one's own, by its number on the server. */
export const keyOf = (line: string) => Object.values(all).filter((s) => s.line === line).map((s) => s.key);
/** Lines still wanted in the shared view: on their way, waiting, or up. */
export const standing = (id: string) => !all[id] || ['sending', 'waiting', 'up'].includes(all[id].state);

export type Sent = 'sent' | 'later' | { why: string; wait?: number };
export async function send(e: Pick<Entry, 'id' | 'text' | 'lang'>, parent?: string, trap?: string): Promise<Sent> {
  const key = all[e.id]?.key ?? server.newKey(), before = all[e.id], r = await server.submit(e.text, e.lang, key, parent ?? all[e.id]?.parent, trap);
  if (!r) { keep(e.id, { key, state: 'sending', parent }); return 'later'; }
  // A line that was turned down before keeps its key, so that it can be tried again.
  if (!r.ok) { if (before?.state !== 'declined') { delete all[e.id]; set(KEY, all); } return { why: r.why ?? 'bad', wait: r.wait }; }
  keep(e.id, { key, state: r.status ?? 'waiting', line: r.id, parent: parent ?? before?.parent, care: r.care, why: r.why, held: false, slow: false, reply: undefined }); return 'sent';
}
/** Take a line out of the shared garden. If there is no connection it is tried again later. */
export async function withdraw(id: string): Promise<boolean> {
  const s = all[id]; if (!s) return true; delete all[id]; set(KEY, all); back.push(s.key); set(GONE, back); return settle();
}
async function settle() { for (const k of [...back]) if ((await server.takeBack(k))?.ok) { back = back.filter((o) => o !== k); set(GONE, back); } else return false; return true; }
/** Send what is waiting to go, and ask what became of the rest. Returns the ids that changed. */
/** Keys of lines nobody has decided yet, newest first: the ones worth listening for. */
export const undecided = () => Object.values(all).filter((s) => s.state === 'waiting').reverse().map((s) => s.key);
let busy = false, once: Set<string> | null = null, more = false;
/** With keys, only those lines are asked about. Asked again meanwhile, it goes round once more, so that no signal is lost. */
export async function catchUp(keys?: string[]): Promise<string[]> {
  if (!server.connected) return []; if (busy) { if (keys) { once ??= new Set(); for (const k of keys) once.add(k); } else more = true; return []; }
  const got = await round(keys); while (more || once) { const k = more ? undefined : [...once!]; more = false; once = null; got.push(...(await round(k))); } return [...new Set(got)];
}
async function round(keys?: string[]): Promise<string[]> {
  busy = true; const changed: string[] = [];
  try {
    if (!(await settle())) return changed; const es = load();
    for (const [id, s] of Object.entries(all)) if (s.state === 'sending') { const e = es.find((o) => o.id === id); if (!e) { delete all[id]; set(KEY, all); continue; } const r = await send(e, s.parent); if (r === 'later') return changed; if (typeof r === 'object') { if (['wait', 'day', 'busy', 'robot', 'bad'].includes(r.why)) { keep(id, s); return changed; } keep(id, { ...s, state: 'declined', why: r.why }); } changed.push(id); }
    const open = Object.entries(all).filter(([, s]) => (s.state === 'waiting' || s.state === 'up') && (!keys || keys.includes(s.key))).reverse().sort(([, a], [, b]) => Number(b.state === 'waiting') - Number(a.state === 'waiting')).slice(0, 12);
    for (const [id, s] of open) { const r = await server.status(s.key); if (!r) return changed; const st = r.status === 'unknown' ? 'hidden' : r.status; if (st !== s.state || !!r.reminded !== !!s.reminded || (r.reply ?? '') !== (s.reply ?? '') || !!r.held !== !!s.held || !!r.slow !== !!s.slow || !!r.care !== !!s.care) { keep(id, { state: st, line: r.id ?? s.line, reminded: r.reminded, reply: r.reply ?? undefined, why: r.why ?? undefined, held: r.held, slow: r.slow, care: r.care }); changed.push(id); } }
    return changed;
  } finally { busy = false; }
}
/** What to say about a shared line, in one or two plain sentences. */
export function fate(e: { id: string; shared?: boolean }): string {
  const s = all[e.id]; if (!s) return e.shared && server.connected ? 'Shared from another device' : ''; if (s.care && s.state !== 'up') return s.reply ? `${CARE} Someone who read it wrote: ${s.reply}` : CARE; const because = s.why && WHY[s.why] ? ' ' + WHY[s.why] : '';
  const t = { sending: 'Not sent yet. It will go when you are back online.', waiting: s.held ? 'It needs a closer look before others can see it. That can take some days.' : s.slow ? 'It is still waiting to be checked. Nothing is lost, and it will appear for others by itself.' : 'It is being checked before others can see it.', up: 'In the shared garden, without your name.' + (s.reminded ? ' It has reminded someone of a blessing of their own.' : ''), declined: `It was not added to the shared garden.${because} It is still yours here.`, hidden: `It is no longer in the shared garden.${because} It is still yours here.`, unknown: '' }[s.state];
  return s.reply ? `${t} Someone who read it wrote: ${s.reply}` : t;
}
/** Turned down, and worth another try with other words. */
export const retry = (id: string) => all[id]?.state === 'declined' && !all[id].care;
export const settled = (id: string) => !all[id] || !['sending', 'waiting'].includes(all[id].state) || !!all[id].care || !!all[id].held;
export const CARE = 'Thank you for trusting this place with that. We have kept it here with you, and out of the shared garden. If you might be in danger, please reach someone near you now, or your local emergency service.';
