/**
 * What this device remembers about the lines it shared. Each has its own secret key, the only proof that a line is yours.
 * Keys stay here: they are never synced, so not even your own account can be tied to a public line through them.
 */
import { load, type Entry } from './store';
import * as server from './server';
export interface Share { key: string; line?: string; state: 'sending' | server.Status; parent?: string; reminded?: boolean; reply?: string; care?: boolean }
const KEY = 'mazeed.shares.v1', GONE = 'mazeed.takeback.v1';
const get = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') ?? d; } catch { return d; } }, set = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* kept for this visit only */ } };
let all: Record<string, Share> = get(KEY, {}), back: string[] = get(GONE, []);
const keep = (id: string, s: Partial<Share>) => { all[id] = { ...all[id], ...s } as Share; set(KEY, all); };
export const shareOf = (id: string): Share | undefined => all[id];
export const mineOnServer = (line: string) => Object.values(all).some((s) => s.line === line);
/** Lines still wanted in the shared view: on their way, waiting, or up. */
export const standing = (id: string) => !all[id] || ['sending', 'waiting', 'up'].includes(all[id].state);

export type Sent = 'sent' | 'later' | 'link' | 'contact' | 'slow' | 'other';
export async function send(e: Pick<Entry, 'id' | 'text' | 'lang'>, parent?: string): Promise<Sent> {
  const key = all[e.id]?.key ?? server.newKey(), r = await server.submit(e.text, e.lang, key, parent ?? all[e.id]?.parent);
  if (!r) { keep(e.id, { key, state: 'sending', parent }); return 'later'; }
  if (!r.ok) { delete all[e.id]; set(KEY, all); return r.why === 'link' || r.why === 'contact' || r.why === 'slow' ? r.why : 'other'; }
  keep(e.id, { key, state: r.status ?? 'waiting', line: r.id, parent, care: r.care }); return 'sent';
}
/** Take a line out of the shared garden. If there is no connection it is tried again later. */
export async function withdraw(id: string): Promise<boolean> {
  const s = all[id]; if (!s) return true; delete all[id]; set(KEY, all); back.push(s.key); set(GONE, back); return settle();
}
async function settle() { for (const k of [...back]) if ((await server.takeBack(k))?.ok) { back = back.filter((o) => o !== k); set(GONE, back); } else return false; return true; }
/** Send what is waiting to go, and ask what became of the rest. Returns the ids that changed. */
let busy = false;
export async function catchUp(): Promise<string[]> {
  if (!server.connected || busy) return []; busy = true; const changed: string[] = [];
  try {
    if (!(await settle())) return changed; const es = load();
    for (const [id, s] of Object.entries(all)) if (s.state === 'sending') { const e = es.find((o) => o.id === id); if (!e) { delete all[id]; set(KEY, all); continue; } const r = await send(e, s.parent); if (r === 'later') return changed; if (r === 'slow') { keep(id, s); return changed; } if (r !== 'sent') keep(id, { ...s, state: 'declined' }); changed.push(id); }
    const open = Object.entries(all).filter(([, s]) => s.state === 'waiting' || s.state === 'up').reverse().sort(([, a], [, b]) => Number(b.state === 'waiting') - Number(a.state === 'waiting')).slice(0, 12);
    for (const [id, s] of open) { const r = await server.status(s.key); if (!r) return changed; const st = r.status === 'unknown' ? 'hidden' : r.status; if (st !== s.state || !!r.reminded !== !!s.reminded || (r.reply ?? '') !== (s.reply ?? '')) { keep(id, { state: st, line: r.id ?? s.line, reminded: r.reminded, reply: r.reply ?? undefined }); changed.push(id); } }
    return changed;
  } finally { busy = false; }
}
/** What to say about a shared line, in one or two plain sentences. */
export function fate(e: { id: string; shared?: boolean }): string {
  const s = all[e.id]; if (!s) return e.shared && server.connected ? 'Shared from another device' : '';
  const t = { sending: 'Not sent yet. It will go when you are back online.', waiting: 'A person will read it before others can see it.', up: 'In the shared garden, without your name.' + (s.reminded ? ' It has reminded someone of a blessing of their own.' : ''), declined: 'It was not added to the shared garden. It is still yours here.', hidden: 'It is no longer in the shared garden. It is still yours here.', unknown: '' }[s.state];
  return s.reply ? `${t} From the person who read it: ${s.reply}` : t;
}
export const CARE = 'Thank you for trusting us with this. A person will read it. If you might be in danger, please reach someone near you now, or your local emergency service.';
