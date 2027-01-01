/**
 * Everything that crosses the network. Reading and writing need no account.
 * Without VITE_SUPABASE_URL the app runs on its own, and nothing leaves the device.
 */
import { flag, isDemo } from './store';
import type { SupabaseClient, RealtimeClient, RealtimeChannel } from '@supabase/supabase-js';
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
/** What came and went since a mark, for catching up after a sleep or while the live connection is away. null: no answer. */
export interface News { mark: number; old?: boolean; lines?: Line[]; gone?: string[]; reminded?: string[] }
export const news = (since: number | null) => rpc<News>('news_since', { p_after: since });
/** The place where the writer of one line is told to look again. Only whoever holds the key can work it out. */
async function ownTopic(key: string) { const h = async (b: BufferSource) => new Uint8Array(await crypto.subtle.digest('SHA-256', b)); return 'line:' + Array.from(await h(await h(new TextEncoder().encode(key))), (b) => b.toString(16).padStart(2, '0')).join(''); }
export interface Hears { new: (l: Line) => void; gone: (id: string) => void; reminded: (id: string) => void; look: (key: string) => void; here: (n: number | null) => void; state: (up: boolean) => void }
/** A random number for being counted once, however many pages are open. It says nothing else, is used for nothing else, and is a new one every day. */
let countMe = ''; const counted = () => { const day = new Date().toISOString().slice(0, 10), [d, k] = (flag.get('here') ?? '').split(':'); if (d === day && /^[0-9a-f]{16}$/.test(k ?? '')) return k; if (!countMe.startsWith(day)) countMe = `${day}:${newKey().slice(0, 16)}`; flag.set('here', countMe); return countMe.slice(11); };
/**
 * The live connection. There is room for 200 at once on the free plan, so a page nobody is looking at gives its place back,
 * and a page that is refused steps aside for a while instead of knocking. `up` says whether to rely on it.
 * It has its own connection without the account, so listening is never tied to who somebody is.
 */
export class Live {
  up = false; private c: RealtimeClient | null = null; private own = new Map<string, RealtimeChannel>(); private keys: string[] = []; private fails = 0; private turn = 0; private timer = 0; private hid = 0;
  constructor(private on: Hears) {
    document.addEventListener('visibilitychange', () => { clearTimeout(this.hid); if (document.hidden) { const at = Date.now(); this.hid = window.setTimeout(() => this.stop(), 45000); this.away = at; } else this.wake(Date.now() - this.away > 15000); });
    addEventListener('offline', () => this.stop()); addEventListener('online', () => this.wake(true)); addEventListener('pagehide', () => this.stop()); addEventListener('pageshow', (e) => { if (e.persisted) this.wake(true); });
  }
  private away = 0;
  /** After a sleep the old connection may look open and be dead, so it is always made anew. */
  private wake(anew: boolean) { if (anew || !this.c) { this.fails = Math.min(this.fails, 1); this.start(); } }
  stop() { this.turn++; clearTimeout(this.timer); const c = this.c; this.c = null; this.own.clear(); this.on.here(null); this.set(false); if (c) { try { c.disconnect(); } catch { /* already gone */ } } }
  private set(up: boolean) { if (up !== this.up) { this.up = up; this.on.state(up); } }
  async start() {
    this.stop(); if (document.hidden || !navigator.onLine) return; const t = this.turn, lib = await import('@supabase/supabase-js').catch(() => null); if (t !== this.turn) return; if (!lib) return this.later();
    const c = (this.c = new lib.RealtimeClient(URL_.replace(/^http/, 'ws') + '/realtime/v1', { params: { apikey: KEY }, accessToken: async () => KEY, reconnectAfterMs: (n: number) => [1000, 3000, 8000][n - 1] ?? 8000 }));
    const ch = c.channel('garden', { config: { private: true } }), mine = () => t === this.turn;
    ch.on('broadcast', { event: 'new' }, (m) => mine() && this.on.new(m.payload as Line)).on('broadcast', { event: 'gone' }, (m) => mine() && this.on.gone(m.payload.id)).on('broadcast', { event: 'reminded' }, (m) => mine() && this.on.reminded(m.payload.id));
    // Given a while to join, or to come back after a stumble. Then the page looks for itself, and this tries again later.
    const give = () => { clearTimeout(this.timer); this.timer = window.setTimeout(() => { if (mine() && !this.up) this.later(); }, 15000); };
    give(); ch.subscribe((s) => { if (!mine()) return; if (s === 'SUBSCRIBED') { clearTimeout(this.timer); this.fails = 0; this.set(true); this.listen(); } else { this.set(false); give(); } });
    // Who is here is only ever counted. Until the first full answer, with oneself in it, the number is not known.
    const me = counted(), here = c.channel('here', { config: { private: true, presence: { key: me } } }); let on = false;
    here.on('presence', { event: 'sync' }, () => { if (!mine() || !on) return; const s = here.presenceState(); this.on.here(me in s ? Object.keys(s).length : null); })
      .subscribe((s) => { if (!mine()) return; on = s === 'SUBSCRIBED'; if (on) void here.track({}); else this.on.here(null); });
  }
  private later() { this.stop(); const n = Math.min(300, 60 * 2 ** this.fails++) * (0.7 + Math.random() * 0.6); this.timer = window.setTimeout(() => this.start(), n * 1000); }
  /** Lines of one's own that are still waiting. */
  watch(keys: string[]) { this.keys = keys.slice(0, 5); this.listen(); }
  private async listen() {
    const c = this.c; if (!c || !this.up) return; for (const [k, ch] of [...this.own]) if (!this.keys.includes(k)) { this.own.delete(k); void ch.unsubscribe(); }
    for (const k of this.keys) { if (this.own.has(k)) continue; const topic = await ownTopic(k); if (c !== this.c || this.own.has(k) || !this.keys.includes(k)) continue; const ch = c.channel(topic, { config: { private: true } }); this.own.set(k, ch); ch.on('broadcast', { event: 'look' }, () => this.on.look(k)).subscribe((s) => { if (s === 'SUBSCRIBED' && this.own.get(k) === ch) this.on.look(k); }); }
  }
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
