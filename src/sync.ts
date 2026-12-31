/** Only for someone who chose to sign in: the private garden, kept the same on each of their devices. */
import { client, googleReady, connected } from './server';
import { flag, load, onSave, save, type Entry } from './store';
import { hash } from './util';
type Row = { id: string; text: string; lang: string; en: string | null; date: number; shared: boolean; from_other: boolean; species: string; hue: number; seed: number; gone: boolean; updated_at: string };
const KEY = 'mazeed.synced.v1', mark = (e: Entry) => hash(JSON.stringify([e.text, e.lang, e.en ?? '', e.date, e.shared, e.fromOther, e.species, e.hue, e.seed])).toString(36);
let synced: { who: string; at: string; seen: Record<string, string> } = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '') || null; } catch { return null; } })() ?? { who: '', at: '', seen: {} };
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(synced)); } catch { /* next time it is all compared again */ } };
export let account: { email: string } | null = null; let changed: () => void = () => {}, timer = 0, running: Promise<boolean> | null = null;
export const available = async () => !!account || (await googleReady());

/** Begin only if they signed in before, or have just come back from Google. */
export async function begin(onChange: () => void): Promise<boolean> {
  changed = onChange; const q = new URLSearchParams(location.search), back = q.has('code') || q.has('error_description'); if (!connected || (!back && flag.get('signed') !== '1')) return false;
  const c = await client(), { data } = await c.auth.getSession(); if (back) { for (const k of ['code', 'error', 'error_code', 'error_description', 'state']) q.delete(k); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); }
  if (!data.session) { flag.set('signed', ''); return back; } account = { email: data.session.user.email ?? '' }; flag.set('signed', '1');
  if (synced.who !== data.session.user.id) { synced = { who: data.session.user.id, at: '', seen: {} }; store(); }
  onSave(() => { clearTimeout(timer); timer = window.setTimeout(run, 900); }); addEventListener('online', () => run()); document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); }); await run(); return back;
}
export async function signIn() { const c = await client(), { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }); return !error; }
/** Everything is sent up first, then taken off this device, so a shared computer keeps nothing of yours. */
export async function signOut(): Promise<boolean> { if (!(await run())) return false; const c = await client(); await c.auth.signOut({ scope: 'local' }); end(); save([]); changed(); return true; }
/** The account and everything in it goes. What is on this device stays. */
export async function forget(): Promise<boolean> { const c = await client(), { data } = await c.rpc('forget_me'); if (!data?.ok) return false; await c.auth.signOut({ scope: 'local' }).catch(() => {}); end(); return true; }
function end() { account = null; flag.set('signed', ''); synced = { who: '', at: '', seen: {} }; store(); }
/** One round at a time. Asked again meanwhile, it goes round once more, so the last change always goes up. */
let again = false;
export function run(): Promise<boolean> { if (running) { again = true; return running; } return (running = (async () => { let ok = false; do { again = false; ok = await round().catch(() => false); } while (again && ok); return ok; })().finally(() => { running = null; })); }
async function round(): Promise<boolean> {
  if (!account) return false; const c = await client(), rows: Row[] = [];
  for (let from = 0; ; from += 500) { let q = c.from('garden').select('*').order('id').range(from, from + 499); if (synced.at) q = q.gt('updated_at', synced.at); const { data, error } = await q; if (error) return false; rows.push(...(data as Row[])); if (data.length < 500) break; }
  if (!account) return false; const mine = new Map(load().map((e) => [e.id, e])); let moved = false;
  for (const r of rows) {
    const here = mine.get(r.id); if (r.updated_at > synced.at) synced.at = r.updated_at;
    // Changed here since the last time: ours is the newer thought, and goes up below.
    if (here && synced.seen[r.id] && synced.seen[r.id] !== mark(here)) continue; if (!here && synced.seen[r.id] && !r.gone) continue;
    if (r.gone) { if (here) { mine.delete(r.id); moved = true; } delete synced.seen[r.id]; continue; }
    const e: Entry = { id: r.id, text: r.text, lang: r.lang, en: r.en ?? undefined, date: r.date, shared: r.shared, fromOther: r.from_other, species: r.species, hue: r.hue, seed: r.seed }; if (!here || mark(here) !== mark(e)) { mine.set(r.id, e); moved = true; } synced.seen[r.id] = mark(e);
  }
  if (moved) save([...mine.values()].sort((a, b) => a.date - b.date), true);
  const up = [...mine.values()].filter((e) => synced.seen[e.id] !== mark(e)).map((e) => ({ id: e.id, text: e.text, lang: e.lang, en: e.en ?? null, date: e.date, shared: e.shared, from_other: e.fromOther, species: e.species, hue: e.hue, seed: e.seed, gone: false }));
  const off = Object.keys(synced.seen).filter((id) => !mine.has(id)).map((id) => ({ id, text: '', lang: 'und', en: null, date: 0, shared: false, from_other: false, species: 'k0', hue: 0, seed: 0, gone: true })), all = [...up, ...off];
  for (let i = 0; i < all.length; i += 200) { const part = all.slice(i, i + 200), { error } = await c.from('garden').upsert(part, { onConflict: 'user_id,id' }); if (error) { store(); if (moved) changed(); return false; } for (const p of part) if (p.gone) delete synced.seen[p.id]; else synced.seen[p.id] = mark(mine.get(p.id)!); }
  store(); if (moved) changed(); return true;
}
