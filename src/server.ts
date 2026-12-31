/**
 * Everything that crosses the network. Reading and writing need no account.
 * Without VITE_SUPABASE_URL the app runs on its own, and nothing leaves the device.
 */
import { flag, isDemo } from './store';
import type { SupabaseClient } from '@supabase/supabase-js';
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ?? '', KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) ?? '';
export const connected = !!(URL_ && KEY) && !isDemo;
export interface Line { id: string; text: string; lang: string; parent: string | null; place: number; day: string; reminded: boolean }
export type Status = 'waiting' | 'up' | 'declined' | 'hidden' | 'unknown';

/** null means the server could not be reached in time. The caller decides what to say. */
async function ask<T>(path: string, body?: unknown, ms = 10000): Promise<T | null> {
  try {
    const r = await fetch(URL_ + path, { method: body === undefined ? 'GET' : 'POST', headers: { apikey: KEY, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(ms), cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!r.ok) return null; const t = await r.text(); return (t ? JSON.parse(t) : {}) as T;
  } catch { return null; }
}
const rpc = <T>(name: string, args: Record<string, unknown>, ms?: number) => ask<T>('/rest/v1/rpc/' + name, args, ms);

// ---------- reading: only ever a small window of what is near ----------
let cursor = Math.random();
/** The next few lines along the way, coming round to the beginning at the end. Lines that belong together come together. */
export async function near(n: number): Promise<Line[] | null> {
  const a = await ask<Line[]>(`/rest/v1/lines?select=*&place=gt.${cursor}&order=place&limit=${n}`); if (!a) return null;
  let all = a; if (a.length < n) { const b = await ask<Line[]>(`/rest/v1/lines?select=*&place=lte.${cursor}&order=place&limit=${n - a.length}`); if (!b) return null; all = [...a, ...b]; }
  if (all.length) cursor = all[all.length - 1].place; return all;
}
export const fresh = (n: number) => ask<Line[]>(`/rest/v1/lines?select=*&order=day.desc,place&limit=${n}`);

/** Which of these are still shared. A line hidden while we were not listening must not linger on a screen. */
export async function still(ids: string[]): Promise<Set<string> | null> { const r = await ask<{ id: string }[]>(`/rest/v1/lines?select=id&id=in.(${ids.join(',')})`); return r && new Set(r.map((x) => x.id)); }

// ---------- writing ----------
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
export interface Answer { ok: boolean; why?: string; wait?: number; id?: string; status?: Status; care?: boolean }
/** A signed note of when writing began. Without one, or sooner than a few seconds after it, a line is not taken. Each is good for one line. */
let begun: { mark: string; at: number } | null = null;
export async function begin(again = false) { if (!connected || (begun && !again && Date.now() - begun.at < 36e6)) return; const r = await rpc<string>('begin_write', {}); if (typeof r === 'string') begun = { mark: r, at: Date.now() }; }
/** A code this browser made up for itself, so that one person's limit is not everybody's. The server keeps only a scrambled form, for two days at most. */
const device = () => { let d = flag.get('device'); if (!d || !/^[0-9a-f]{32}$/.test(d)) flag.set('device', (d = newKey().slice(0, 32))); return d; };
export async function submit(text: string, lang: string, key: string, parent?: string, trap = ''): Promise<Answer | null> {
  for (let i = 0; ; i++) {
    if (!begun) await begin(); const r = await rpc<Answer>('submit_line', { p_text: text, p_lang: lang, p_key: key, p_parent: parent ?? null, p_begun: begun?.mark ?? '', p_device: device(), p_name: trap });
    if (r?.why !== 'early' || i > 1) { if (r?.ok) { begun = null; } return r?.why === 'early' ? null : r; }
    // Sent quickly, or from a page that was open since yesterday: take a new note if needed, wait a breath, and send it again.
    if ((r.wait ?? 4) >= 4) await begin(true); await new Promise((f) => setTimeout(f, ((r.wait ?? 3) + 0.2) * 1000));
  }
}
export const status = (key: string) => rpc<{ id?: string; status: Status; reply?: string | null; reminded?: boolean; why?: string | null; care?: boolean; held?: boolean; slow?: boolean }>('line_status', { p_key: key });
export const takeBack = (key: string) => rpc<{ ok: boolean }>('take_back', { p_key: key });
export const remind = (line: string) => rpc('remind', { p_line: line });
export const report = (line: string, reason: string) => rpc<{ ok: boolean }>('report_line', { p_line: line, p_reason: reason });

// ---------- translation ----------
/** Asked once a day, so that nobody is offered a button that can only fail. */
export async function canTranslate(): Promise<boolean> {
  if (!connected) return false; const [on, at] = (flag.get('translate') ?? '').split(':'); if (at && Date.now() - Number(at) < 864e5 / 2) return on === '1';
  const r = await ask<{ on: boolean }>('/functions/v1/translate', { check: true }); if (r) flag.set('translate', `${r.on ? 1 : 0}:${Date.now()}`); return !!r?.on;
}
export async function translate(line: string, to: string): Promise<string | null> {
  const kept = await ask<{ text: string }[]>(`/rest/v1/translations?select=text&line_id=eq.${line}&lang=eq.${to}`); if (kept?.[0]) return kept[0].text;
  return (await ask<{ text?: string }>('/functions/v1/translate', { line, to }, 25000))?.text ?? null;
}

// ---------- live arrivals and signing in: loaded only when needed ----------
let made: Promise<SupabaseClient> | null = null;
export const client = () => (made ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL_, KEY, { auth: { flowType: 'pkce', storageKey: 'mazeed.account', detectSessionInUrl: true } })));
export async function live(on: { new: (l: Line) => void; gone: (id: string) => void; reminded: (id: string) => void; state: (ok: boolean) => void }) {
  const c = await client();
  c.channel('garden', { config: { private: true } }).on('broadcast', { event: 'new' }, (m) => on.new(m.payload as Line)).on('broadcast', { event: 'gone' }, (m) => on.gone(m.payload.id)).on('broadcast', { event: 'reminded' }, (m) => on.reminded(m.payload.id)).subscribe((s) => on.state(s === 'SUBSCRIBED'));
}
export const googleReady = async () => connected && !!(await ask<{ external?: { google?: boolean } }>('/auth/v1/settings'))?.external?.google;

// ---------- quiet error notes: what broke and where, never what anyone wrote ----------
let told = 0;
export function watchErrors() {
  if (!connected || import.meta.env.DEV) return;
  const tell = (e: unknown, at = '') => {
    if (told++ >= 5) return; const x = e instanceof Error ? e : new Error(String(e)), where = at || (x.stack?.match(/([\w-]+\.js:\d+:\d+)/)?.[1] ?? '');
    rpc('log_error', { p_message: `${x.name}: ${x.message}`.replace(/(["'`“‘]).*?\1/g, '…').replace(/[^\x20-\x7e…]+/g, '…').slice(0, 160), p_place: where, p_version: __VERSION__ });
  };
  addEventListener('error', (e) => { if (e.message) tell(e.error ?? e.message, e.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : ''); }); addEventListener('unhandledrejection', (e) => tell(e.reason));
}
