import './style.css';
import type { Node, Thread, World } from './world/world';
import { Plan, apart, spiral, type Spot } from './world/layout';
import { el, said } from './said';
import { Ritual, lift } from './ritual';
import { LANGS, VIEWER, defaultLang, detect, isRtl, langOf } from './lang';
import { flag, isDemo, load, save, type Entry } from './store';
import { clamp, hash } from './util';
import { Previews } from './previews';
import * as server from './server';
import { Here } from './here';
import * as shares from './shares';
import * as sync from './sync';
import { connected, type Line } from './server';
import { gently, trouble } from './check';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search), root = document.documentElement, body = document.body;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), mq = matchMedia('(prefers-reduced-motion: reduce)');
let W: World | null = null, P: Previews | null = null, view: 'shared' | 'mine' = 'shared', busy = false;
const ritual = new Ritual($<HTMLCanvasElement>('fx'));
const say = (t: string) => { $('say').textContent = ''; setTimeout(() => ($('say').textContent = t), 60); };

// ---------- what is here ----------
const KINDS = 6, HUES = 7;
const node = (p: Pick<Node, 'id' | 'text' | 'lang' | 'at'> & Partial<Node>): Node => ({ kind: 0, hue: 0, seed: hash(p.id + p.text), g: 1, delay: 0, rate: 1 / 3.6, glow: 0, gain: 0, gave: 0, ...p });
const plan = new Plan(), shared = { nodes: [] as Node[], threads: [] as Thread[] };
const FULL = 60; // how many lines are near at once
const ofEntry = (e: Entry, at: Spot, id = e.id): Node => node({ id, text: e.text, lang: e.lang, date: e.date, mine: true, shared: e.shared, fromOther: e.fromOther, at, kind: hash(e.species) % KINDS, hue: e.hue % HUES, seed: e.seed });
const ofLine = (l: Line, at: Spot): Node => { const h = hash(l.id); return node({ id: l.id, text: l.text, lang: l.lang, line: true, parent: l.parent ?? undefined, at, kind: h % KINDS, hue: (h >>> 7) % HUES, seed: h, gain: l.reminded ? 1 : 0, gave: l.reminded ? 1 : 0 }); };
// The shared place lives in the world while it is shown, and is set aside while someone is among their own.
const inWorld = () => !!W && view === 'shared', here = () => (inWorld() ? W!.nodes : shared.nodes);
/** Every line this page has held since it opened, so that news heard twice does not bring one back. */
const known = new Set<string>(); addEventListener('resize', () => around.turned()); const around = new Here($('here'), () => (innerHeight <= 480 || innerWidth < 360 ? 0 : document.querySelector('.pair')!.getBoundingClientRect().left - $('here').getBoundingClientRect().left - 6)); let mark_: number | null = null, live: server.Live | null = null;
function put(n: Node, from?: Node, grown = true) { if (n.line) known.add(n.id); if (inWorld()) { if (!W!.get(n.id)) { W!.add(n); if (from) W!.threads.push({ from, to: n, g: grown ? 1 : 0, rate: 1 / 5 }); } } else if (!shared.nodes.some((o) => o.id === n.id)) { shared.nodes.push(n); if (from) shared.threads.push({ from, to: n, g: 1, rate: 0.4 }); } }
function drop(n: Node, rate = 0.5) { plan.forget(n.at); if (inWorld()) { n.gone = true; n.delay = 0; n.rate = rate; } else { shared.nodes = shared.nodes.filter((o) => o !== n); shared.threads = shared.threads.filter((t) => t.from !== n && t.to !== n); } }
const born = performance.now(), quietly = (n: Node) => { const start = performance.now() - born < 12000; n.g = start ? 0.45 : 0; n.rate = start ? 0.5 : 0.3; n.delay = Math.random() * (start ? 0.5 : 1.6); };
function ownShared() { for (const e of load().filter((e) => e.shared && shares.standing(e.id))) if (!here().some((o) => o.id === e.id)) put(ofEntry(e, plan.open(7))); }
const reported: string[] = (flag.get('reported') ?? '').split(',').filter(Boolean);
/** Real lines take their places. Returns how many were new. */
function settle(lines: Line[], soft = true): number {
  let k = 0; const at = new Map(here().map((n) => [n.id, n]));
  // A line comes after the one that reminded it, so the thread has both ends.
  const left = lines.filter((l) => !at.has(l.id) && !reported.includes(l.id) && !shares.mineOnServer(l.id)); left.sort((a, b) => Number(!!a.parent && left.some((o) => o.id === a.parent)) - Number(!!b.parent && left.some((o) => o.id === b.parent)));
  for (const l of left) { if (at.has(l.id)) continue; const from = l.parent ? at.get(l.parent) : undefined, n = ofLine(l, from ? plan.beside(from.at) : plan.open()); if (soft) quietly(n); put(n, from); at.set(l.id, n); k++; }
  return k;
}
let reach: 'unknown' | 'yes' | 'no' = connected ? 'unknown' : 'no', small = false, rolling = false;
const realCount = () => here().filter((n) => n.line && !n.gone).length;
/** The first few: the newest, then whatever lies along the way. If nothing answers we say so, and try again. */
let tries = 0;
async function gather() {
  if (!connected) { ownShared(); return; } ownShared(); const [f, n, w] = await Promise.all([server.fresh(10), server.near(34), server.news(null)]); if (w) mark_ = w.mark;
  if (!f || !n) { reach = 'no'; state(); setTimeout(gather, Math.min(20000, 4000 * ++tries)); return; }
  const first = reach === 'unknown' || !realCount(); tries = 0; reach = 'yes'; settle([...f, ...n]); small = n.length < 34; state(); if (first) settleView(); if (!W && dL.open) fillList();
}
/** As lines are read, a few new ones come into view and the ones read longest ago let go, so any number can live here. */
async function roll() {
  if (rolling || small || reach !== 'yes') return; rolling = true; const l = await server.near(10); rolling = false; if (!l) return; if (l.length < 10) small = true; settle(l); trim(l);
}
function trim(l: Line[] = []) {
  let over = here().filter((n) => n.line && !n.gone).length - FULL; if (over <= 0) return; const old = here().filter((n) => n.line && !n.gone && n !== open && !n.new && n.id !== W?.lit && !l.some((x) => x.id === n.id)).sort((a, b) => (been.includes(b.id) ? 1 : 0) - (been.includes(a.id) ? 1 : 0) || been.indexOf(a.id) - been.indexOf(b.id));
  for (const n of old) { if (over-- <= 0) break; drop(n, 0.25); }
}
const mineNodes = () => { const es = load(); return es.map((e, i) => ofEntry(e, spiral(i, es.length))); };
const scopeOf = () => (view === 'mine' ? clamp(Math.sqrt((load().length + 3) / 90), 0.5, 1) : clamp(0.58 + (here().filter((n) => !n.gone).length - 12) * 0.03, 0.58, 1));
/** An empty garden is seen from low in the grass, looking along the stream. */
const bareView = () => (W!.look === 'garden' ? { x: -1.2, z: 5, d: 7.5 } : W!.rest());
/** For trying out sizes while developing: ?garden=500 fills Mine with made-up lines. Never part of the published app. */
async function demo() {
  if (!import.meta.env.DEV || !(Number(q.get('garden')) > 0)) return; const { SAMPLES } = await import('../tests/samples'), flat = SAMPLES.flat(), n = Math.min(2000, Number(q.get('garden')));
  save(Array.from({ length: n }, (_, i): Entry => { const s = flat[i % flat.length]; return { id: 'd' + i, text: s.text, lang: s.lang, date: Date.now() - i * 864e5 * 1.7, shared: false, fromOther: i % 4 === 0, species: 'k' + (i % 11), hue: (i * 5) % HUES, seed: hash(s.text + i) }; }));
}

// ---------- the one open line ----------
let open: Node | null = null, verse = true; const stage = $('world'), gl = $('gl'), cap = $('cap'), nav = $('nav'), shut = $('close');
/** The verse greets people, and makes room as soon as they do something. */
const settleIn = () => { if (!verse) return; verse = false; $('opening').classList.add('gone'); $('opening').inert = true; measure(); };
const reading = (on: boolean) => { stage.classList.toggle('reading', on); cap.classList.toggle('on', on); cap.inert = nav.inert = shut.inert = !on; };
const measure = () => {
  if (W) W.shiftTo = busy || cap.classList.contains('on') ? -W.h * 0.215 : verse && W.h > 480 ? -W.h * (W.h < 640 ? 0.2 : 0.1) : 0; const b = cap.querySelector<HTMLElement>('.body'); if (!b) return;
  const long = b.scrollHeight > b.clientHeight + 4; b.classList.toggle('long', long); if (long) { b.tabIndex = 0; b.setAttribute('role', 'group'); b.setAttribute('aria-label', 'The words'); } else b.removeAttribute('tabindex');
};
function hideCap() { if (!cap.classList.contains('on')) return; const was = open; const a = document.activeElement, had = cap.contains(a) || nav.contains(a) || a === shut; reading(false); open = null; if (W) W.lit = null; measure(); labels(); if (had) gl.focus({ preventScroll: true }); if (was?.mine && view === 'shared' && !busy && !shares.standing(was.id)) drop(was); }
/** Close it, and step back to where several can be seen. */
function closeLine() { const n = open; halt(); hideCap(); if (n && W && !busy) W.go((here_().length <= 12 && W.vista(() => 1, room())) || W.rest(n), 1500); }
const hasMine = (p: { text: string }) => load().some((e) => e.text === p.text);
const day = (d: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
/** The lines opened so far, so that Previous always goes back the way one came. */
let path: string[] = [], pathAt = -1, reads = 0, canTr = false;
const tell = (n: Node, f: () => void) => said(n, f, n.line && canTr ? () => server.translate(n.id, VIEWER) : undefined);
function read(n: Node, o: { note?: string; stay?: boolean; focus?: boolean; walked?: boolean } = {}) {
  halt(); settleIn(); if (++reads % 5 === 0) roll(); if (!o.walked && path[pathAt] !== n.id) { path = [...path.slice(0, pathAt + 1), n.id].slice(-200); pathAt = path.length - 1; }
  const s = tell(n, measure), b = el('div', 'body'), acts = $('acts'); b.append(s.orig); if (s.toggle) b.append(s.toggle); if (s.tr) b.append(s.tr);
  const note = o.note ?? (n.mine && n.date ? [day(n.date), shares.fate({ id: n.id, shared: n.shared })].filter(Boolean).join('. ') : ''); if (note) b.append(el('p', 'note', note)); acts.replaceChildren();
  if (!n.mine) { const m = el('button', 'plate metoo', hasMine(n) ? 'In yours too' : 'Me too'); m.type = 'button'; m.disabled = hasMine(n); m.onclick = () => meToo(n, m); acts.append(m); } else again(n);
  open = n; seen(n); $('report').hidden = !n.line; reading(true); cap.replaceChildren(b); $('prev').hidden = $('next').hidden = here_().length < 2; P?.clear(); measure(); document.fonts.ready.then(() => open === n && measure());
  if (W) { W.lit = n.id; if (!o.stay) W.go(W.to(n, 0.8), 2200); }
  if (o.focus) setTimeout(() => ($('next').hidden ? shut : $('next')).focus({ preventScroll: true }), 80); labels(); say(n.text);
}
/** A line that was turned down can be changed and tried again, from wherever it is read. */
function again(n: Node) { const e = shares.retry(n.id) ? load().find((o) => o.id === n.id) : null; if (!e || $('acts').querySelector('.again')) return; const b = el('button', 'plate again', 'Change and try again'); b.type = 'button'; b.onclick = () => openWrite(e, undefined, true); $('acts').replaceChildren(b); }
const here_ = () => (W?.nodes ?? []).filter((n) => !n.gone);
function step(by: 1 | -1) {
  if (!W || busy) return; let i = pathAt + by; while (path[i] && (!W.get(path[i]) || W.get(path[i])!.gone)) i += by; const known = path[i] ? W.get(path[i]) : null; if (known) { pathAt = i; read(known, { walked: true }); return; }
  const n = by > 0 ? after(open) : before(open); if (!n) return; if (by > 0) { path = [...path.slice(0, pathAt + 1), n.id]; pathAt = path.length - 1; } else { path = [n.id, ...path.slice(Math.max(0, pathAt))]; pathAt = 0; } read(n, { walked: true });
}
$('next').onclick = () => step(1); $('prev').onclick = () => step(-1); shut.onclick = closeLine;

// ---------- lines that show themselves, and a slow walk among them ----------
let idleAt = 0, rest = 16000; const been: string[] = [];
const seen = (n: Node) => { const i = been.indexOf(n.id); if (i >= 0) been.splice(i, 1); been.push(n.id); while (been.length > Math.min(40, (W?.nodes.length ?? 2) * 0.7)) been.shift(); };
function after(n: Node | null): Node | null {
  if (!W) return null; const pool = W.nodes.filter((o) => o !== n && !o.gone && o.g > 0.3), child = n && pool.find((o) => o.parent === n.id && !been.includes(o.id)); if (child) return child;
  const fresh = pool.filter((o) => !been.includes(o.id)), from = n?.at ?? { u: 0, v: 0.25 }; return (fresh.length ? fresh : pool).sort((a, b) => apart(a.at, from) - apart(b.at, from))[0] ?? null;
}
const before = (n: Node | null): Node | null => here_().filter((o) => o !== n && !been.includes(o.id)).sort((a, b) => apart(a.at, n?.at ?? a.at) - apart(b.at, n?.at ?? b.at))[0] ?? here_().find((o) => o !== n) ?? null;
const free = () => !busy && !open && !document.querySelector('dialog[open]') && !!$('menu-items').hidden;
/** Left alone, the view wanders slowly to lines that have not shown themselves for longest. */
function wander(now: number) {
  if (!W || !P || !free() || W.paused || W.reduced || W.held || W.flying || now - idleAt < rest || !P.count) return; const w = W; idleAt = now;
  const seenAt = (n: Node) => { const t = P!.shownAt(n); return t ? clamp((now - t) / 60000, 0.02, 0.6) : 1; }, away = here_().some((n) => { const s = w.screen(n); return !s.front || s.x < 20 || s.x > w.w - 20 || s.y < 110 || s.y > w.h - 130; }), to = away ? w.vista(seenAt, { top: 130, bottom: 110 }) : null; if (!to) return;
  rest = 24000; const v = { ...to }; delete v.d; delete v.fov; if (w.look === 'garden' && w.view.d > 24) v.d = 20; w.go(v, 9000);
}
/** The first view: wherever most lines are, as long as nobody has begun to look around. */
const room = () => ({ top: verse ? $('lede').getBoundingClientRect().bottom + 84 : 150, bottom: 120 });
function settleView() { if (!W || !verse || view !== 'shared') return; W.scope = scopeOf(); const v = W.vista((n) => (n.line ? 1.4 : 1), room()) ?? bareView(); if (performance.now() < 5000) { W.stop(); Object.assign(W.view, v); } else W.go(v, 2600); }
function halt() { rest = 14000; idleAt = performance.now(); }
const nearest = () => W && here_().filter((n) => !been.includes(n.id)).sort((a, b) => off(a) - off(b))[0] || here_()[0] || null;
const off = (n: Node) => { const s = W!.screen(n); return s.front ? Math.hypot(s.x - W!.w / 2, s.y - W!.h * 0.7) : 1e6; };
const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
let kept: { x: number; y: number; w: number; h: number }[] = [], keptAt = 0;
/** What the previews must leave clear. Looked up a few times a second, not every frame. */
const blocked = () => { const now = performance.now(); if (now - keptAt > 200) { keptAt = now; kept = [$('dock'), $('top'), $('here'), $('where'), $('empty'), $('net'), $('hint'), ...(verse ? [...$('opening').querySelectorAll('.ayah, .meaning, .cite, .lede')] : [])].map(box).filter((b) => b.w && b.h); kept.push({ x: 0, y: innerHeight - 132, w: innerWidth, h: 60 }); } return kept; };
const mark = (n: Node) => (n.new ? 'Just arrived' : n.mine && view === 'shared' ? (['waiting', 'sending'].includes(shares.shareOf(n.id)?.state ?? '') ? shares.shareOf(n.id)?.care || shares.shareOf(n.id)?.held ? 'Yours, only you see it' : 'Yours, being checked' : 'Yours') : n.mine && shares.retry(n.id) ? 'Not shared. Tap to see why' : n.mine && n.fromOther ? 'You said me too' : '');

// ---------- arrivals: only ever in the world ----------
function growFrom(src: Node, n: Node, delay = 4.2) { n.g = 0; n.delay = delay; n.rate = 1 / 7; put(n, src, false); src.gave = Math.max(src.gave, 1); return n; }
/** Room for a newcomer where the person is looking now, if there is any; otherwise wherever there is room. */
function inSight(l: Line): Spot {
  if (inWorld() && !document.hidden) { const best = W!.ahead(() => { let best: Spot | null = null, bd = 4.2; const top = verse ? room().top : 150; for (let i = 0; i < 120; i++) { const p = { u: Math.random() * 2 - 1, v: Math.random() }, s = W!.screen(ofLine(l, p)); if (!s.front || s.x < 46 || s.x > W!.w - 46 || s.y < top + 20 || s.y > W!.h - 150) continue; const d = Math.min(9, plan.near(p)); if (d > bd) { bd = d; best = p; } if (d >= 9) break; } return best; }); if (best) { plan.used.push(best); return best; } }
  return plan.open();
}
const arrivals = {
  new(l: Line) {
    if (shares.mineOnServer(l.id)) { tend(shares.keyOf(l.id)); return; } if (known.has(l.id) || here().some((n) => n.id === l.id) || reported.includes(l.id)) return; if (l.text.length > 280) return;
    const from = here().find((n) => n.id === l.parent && !n.gone), n = ofLine(l, from ? plan.beside(from.at) : inSight(l)); if (from) growFrom(from, n, 2.4); else { n.g = 0; n.delay = 0.2; put(n); } n.rate = 1 / 4.5; n.new = true; P?.soon(n); trim(); idleAt = performance.now(); if (W && view === 'shared') W.scope = scopeOf(); state(); if (realCount() === 1 && !open) settleView(); if (!W && dL.open && view === 'shared') fillList();
  },
  gone(id: string) { known.delete(id); const n = here().find((o) => o.id === id); if (n) { if (n === open) hideCap(); drop(n, 0.5); setTimeout(state, 2300); } if (shares.mineOnServer(id)) tend(shares.keyOf(id)); if (!W && dL.open && view === 'shared') fillList(); },
  reminded(id: string) { const n = here().find((o) => o.id === id); if (n && n.gave < 1) n.gave = 1; if (shares.mineOnServer(id)) tend(shares.keyOf(id)); },
  look(key: string) { tend([key]); },
  here(n: number | null) { around.set(n); },
  /** Connected, perhaps after a while away: ask what was missed meanwhile. */
  state(ok: boolean) { if (ok) { if (reach === 'no') gather(); else freshen(); } },
};
/** See what became of what this person shared, and let the world follow. */
async function tend(keys?: string[]) {
  if (!connected) return; const ids = await shares.catchUp(keys); live?.watch(shares.undecided()); if (!ids.length) return;
  for (const id of ids) if (!shares.standing(id)) { const n = here().find((o) => o.id === id); if (n && n !== open) drop(n); } if (dL.open && view === 'mine') fillList();
  for (const id of ids) heard(id);
}
/** Something was decided about a line of theirs: say so where they are looking, or quietly at the edge. */
async function heard(id: string) {
  while (busy) await wait(300); const s = shares.shareOf(id); if (!s) return; const no = s.state === 'declined' && !s.care, up = s.state === 'up', e = load().find((o) => o.id === id);
  if (open?.id === id && e) { const p = cap.querySelector('.note'), t = up && !s.reminded ? 'It is in the garden now. Everyone can read it, without your name.' : shares.fate(e); if (p && p.textContent !== t) { p.textContent = t; again(open); measure(); say(t); } }
  else if (no && !dL.open) { $('net').textContent = 'One of your lines was not shared. Open Mine to see why.'; hint(); setTimeout(net, 9000); }
}
/** The server says when something was decided. This only makes sure: seldom while the live connection is up, often at first when it is not. */
async function follow(id: string) { live?.watch(shares.undecided()); let next = 0; for (const s of [2, 2, 3, 4, 5, 8, 12, 20, 30, 60]) { await wait(s * 1000); if (shares.settled(id)) return; next += s; if (!document.hidden && (!live?.up || next >= 10)) { next = 0; await tend(); } } }
/** Live messages can be missed: a phone that slept, a connection that dropped, no room on the live channel. Then ask what changed since. */
let asking = false;
async function freshen() {
  if (!connected || reach !== 'yes' || document.hidden || asking) return; asking = true; const w = await server.news(mark_).finally(() => (asking = false)); if (!w) return; const first = mark_ === null; mark_ = w.mark;
  if (w.lines) { for (const id of w.gone ?? []) arrivals.gone(id); for (const id of w.reminded ?? []) arrivals.reminded(id); const l = w.lines.filter((x) => !known.has(x.id)), last = l.slice(-6); if (l.length > 6 && settle(l.slice(0, -6))) state(); last.forEach((x, i) => setTimeout(() => arrivals.new(x), i * 900)); return; }
  if (!w.old && !first) return;
  // Away for more than a day: compare everything that is here.
  const ids = here().filter((n) => n.line && !n.gone).map((n) => n.id), [ok, f] = await Promise.all([ids.length ? server.still(ids) : null, server.fresh(10)]);
  if (ok) for (const id of ids) if (!ok.has(id)) arrivals.gone(id); if (f && settle(f)) state();
}
/** Say truthfully what this place holds just now: lines, none yet, or no answer. An unanswered call must never look like an empty garden. */
function state() {
  const none = !here().some((n) => !n.gone && n.g >= 0), own = view === 'mine', bare = own ? !load().length : none && connected && reach !== 'unknown', box = $('empty'), t = box.querySelector('h2')!, d = box.querySelector('p')!;
  if (own) { t.textContent = 'Nothing here yet'; d.textContent = 'Start with something small from today. It will be here on a day you need it.'; }
  else if (reach === 'no') { t.textContent = navigator.onLine ? 'The shared garden is not answering' : 'You are offline'; d.textContent = 'So we cannot show what people have shared just now. We keep trying. What you write is kept safe on this device.'; }
  else { t.textContent = 'The garden is waiting for its first gratitudes'; d.textContent = 'Yours could be the first. Nobody will see your name.'; }
  box.hidden = !bare || !!open; if (!box.hidden) $('hint').hidden = true; stage.classList.toggle('bare', bare && !own); $('write').textContent = bare && !own && reach === 'yes' ? 'Write the first' : 'Write yours'; $('where').hidden = !own || bare || !!open;
  $('lede').textContent = none ? 'A garden where people share what they are grateful to Allah for.' : 'People share what they are grateful to Allah for. Tap a line to read it, or write your own.'; net();
}
/** One quiet sentence about the connection. Nothing blocks, nothing blinks. */
function net() { const t = !connected || isDemo || !$('empty').hidden ? '' : !navigator.onLine ? 'You are offline. What you write is kept here.' : reach === 'no' ? 'The shared garden is not answering. Trying again.' : reach === 'unknown' && performance.now() > 900 ? 'Gathering what people have shared' : ''; if ($('net').textContent !== t) { $('net').textContent = t; hint(); } }
addEventListener('offline', state); addEventListener('online', () => { state(); if (reach === 'no') gather(); else freshen(); tend(); });

// ---------- me too ----------
const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function meToo(n: Node, btn?: HTMLButtonElement) {
  if (hasMine(n)) return; if (n.line) server.remind(n.id); const e: Entry = { id: newId(), text: n.text, lang: n.lang, date: Date.now(), shared: false, fromOther: true, species: 'k' + n.kind, hue: n.hue, seed: hash(n.text + Date.now()) }, kept = save([...load(), e]);
  if (W && view === 'shared') { const k = growFrom(n, node({ ...ofEntry(e, plan.beside(n.at), 'k' + e.id), kind: n.kind, parent: n.id })); if (btn && open === n) { const mid = { at: { u: n.at.u * 0.72 + k.at.u * 0.28, v: n.at.v * 0.72 + k.at.v * 0.28 } } as Node, to = W.to(mid, 0.3); W.go(to, 5000); } }
  if (btn) { cap.querySelector('.note')?.remove(); cap.querySelector('.body')!.append(el('p', 'note', kept ? 'Kept in Mine too. A new flower grows for you.' : 'Here for now, but this browser is not letting us save it')); btn.textContent = 'Say it in my words'; btn.classList.add('done'); btn.onclick = () => openWrite(e, n.line ? n.id : undefined); measure(); const b = cap.querySelector('.body')!; b.scrollTop = b.scrollHeight; }
  say('Kept in Mine too');
}

// ---------- yours, everyone's, garden, sky ----------
function labels() {
  const sky = W?.look === 'sky', own = view === 'mine'; $('to-garden').setAttribute('aria-pressed', String(!sky)); $('to-sky').setAttribute('aria-pressed', String(sky)); $('own').textContent = own ? 'Everyone’s' : 'Mine'; $('list').textContent = own ? 'My list' : 'All lines'; $('pause').textContent = W?.paused ? 'Let it move' : 'Stay still';
  stage.classList.toggle('own-view', own); $('pause').hidden = !!W?.reduced; $('report').hidden = !open?.line; state();
}
async function show(v: 'shared' | 'mine', keepCam = false) {
  if (v === view) return; halt(); settleIn(); hideCap(); P?.forget(); path = []; pathAt = -1; if (W && v === 'mine') { shared.nodes = W.nodes.filter((n) => !n.gone); shared.threads = W.threads.filter((t) => !t.from.gone && !t.to.gone); } view = v; labels(); if (!W) return; const w = W;
  for (const n of w.nodes) { n.gone = true; n.rate = 2.6; n.delay = 0; }
  await wait(w.reduced ? 0 : 460); if (view !== v) return; const nodes = v === 'mine' ? mineNodes() : shared.nodes, threads = v === 'mine' ? [] : shared.threads;
  nodes.forEach((n) => { n.gone = false; n.g = w.reduced ? 1 : 0; n.rate = 0.75; n.delay = Math.random() * 0.7; }); w.load(nodes, threads); w.scope = scopeOf(); const many = !keepCam && nodes.length > 6 ? w.vista((n) => (n === nodes[nodes.length - 1] ? 3 : 1), { top: 190, bottom: 130 }) : null; if (v === 'mine' && nodes.length) P?.soon(nodes[nodes.length - 1]); if (!keepCam) w.go(many ? many : v === 'mine' ? { ...w.rest(nodes[nodes.length - 1]), ...(w.look === 'garden' ? { d: 15 } : {}) } : w.rest(), 1500); idleAt = performance.now();
}
$('own').onclick = () => { closeMenu(); if (busy) return; if (!W) { view = view === 'shared' ? 'mine' : 'shared'; labels(); return showList(); } show(view === 'shared' ? 'mine' : 'shared'); };
function look(to: 'garden' | 'sky') { closeMenu(); if (!W || busy || W.look === to) return; const keep = open; halt(); settleIn(); P?.clear(); W.turnTo(to, keep); flag.set('look', W.look); labels(); }
$('to-garden').onclick = () => look('garden'); $('to-sky').onclick = () => look('sky');
$('whole').onclick = () => { closeMenu(); if (!W || busy) return; halt(); settleIn(); hideCap(); W.go(W.whole(), 3000); };
$('pause').onclick = () => { closeMenu(); if (!W) return; W.paused = !W.paused; halt(); labels(); };

// ---------- a hint, once ----------
let moves = 0; const hintDone = () => { if (!flag.get('moved')) flag.set('moved', '1'); $('hint').hidden = true; };
function hint() { if ($('net').textContent) $('hint').hidden = true; }
function offerHint() { if (flag.get('moved') || !W || open || !free() || $('net').textContent || !$('empty').hidden || isDemo) return; $('hint').textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to look around, pinch to come closer' : 'Drag to look around, scroll to come closer'; $('hint').hidden = false; setTimeout(() => ($('hint').hidden = true), 16000); }
function handled() { settleIn(); if (++moves > 12) hintDone(); }

// ---------- write ----------
const dW = $<HTMLDialogElement>('d-write'), T = $<HTMLTextAreaElement>('w-text'), Lsel = $<HTMLSelectElement>('w-lang');
let editing: Entry | null = null, reminder: string | undefined, writeLang = flag.get('lang') || defaultLang();
for (const l of LANGS) { const o = el('option', '', l.own); o.value = l.code; if (l.code !== 'und') o.lang = l.code; Lsel.append(o); }
const bare = () => !T.value.trim() || LANGS.some((l) => l.opening.trim() === T.value.trim());
const dress = () => {
  T.placeholder = langOf(Lsel.value).opening.trim().replace(/[،,]$/, '') + '…'; const code = detect(T.value, Lsel.value); T.lang = code === 'und' ? '' : code; T.dir = T.value.trim() ? (isRtl(T.value) ? 'rtl' : 'ltr') : ['ar', 'ur'].includes(Lsel.value) ? 'rtl' : 'ltr'; if (code !== Lsel.value && !bare()) Lsel.value = code;
  const left = 280 - [...T.value].length; $('w-count').textContent = left <= 60 ? `${left} left` : ''; if (!CSS.supports('field-sizing', 'content')) { T.style.height = 'auto'; T.style.height = T.scrollHeight + 'px'; }
};
Lsel.onchange = () => { const b = bare(); writeLang = Lsel.value; flag.set('lang', writeLang); if (b) T.value = ''; dress(); T.focus(); T.setSelectionRange(T.value.length, T.value.length); };
T.oninput = () => { T.value = T.value.replace(/\n+/g, ' '); $('w-err').textContent = ''; T.removeAttribute('aria-invalid'); dress(); };
// The return key only puts the keyboard away. Sharing is always a press on the button that says so.
T.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); if (matchMedia('(pointer: coarse)').matches) T.blur(); else $($('w-share').hidden ? 'w-keep' : 'w-share').focus(); } };
const label = (id: string, big: string, small: string) => { const b = $(id); b.querySelector('span')!.textContent = big; b.querySelector('small')!.textContent = small; };
let trying = false;
/** Two buttons, chosen afresh every time: nothing is preselected and nothing is remembered, so nothing private can go out by habit. */
function openWrite(edit: Entry | null = null, from?: string, again = false) {
  if (busy) return; halt(); settleIn(); editing = edit; reminder = from; trying = again; if (!edit) hideCap(); server.begin(); T.value = edit ? edit.text : ''; $<HTMLInputElement>('w-more').value = ''; Lsel.value = edit ? edit.lang : writeLang; const both = connected && (!edit || !!from || again);
  $('w-title').textContent = again ? 'Say it another way' : edit ? 'Say it in your own words' : 'What are you grateful to Allah for?'; $('w-err').textContent = ''; T.removeAttribute('aria-invalid'); $('w-share').hidden = !both; $('w-two').classList.toggle('one', !both); $('w-keep').className = both ? 'line' : 'solid';
  label('w-share', 'Share with everyone', 'Without your name'); label('w-keep', edit && !both ? 'Keep these words' : 'Only for me', sync.account ? 'Kept in your account' : 'Stays on this device');
  $('w-note').textContent = both ? 'Anyone can read a shared line. It is checked before it appears. Leave out full names and contact details.' : !edit ? 'This copy is not connected to the shared garden, so nothing leaves this device.' : edit.fromOther ? 'This changes your own line. The one that reminded you stays as it is.' : shares.shareOf(edit.id) ? 'This changes your own copy. The shared one stays as you wrote it, until you take it back.' : 'This changes your own line.';
  dW.showModal(); dress(); T.focus(); if (edit && !again) T.select(); else T.setSelectionRange(T.value.length, T.value.length);
}
$('write').onclick = () => openWrite();
const refuse = (t: string) => { $('w-err').textContent = t; T.setAttribute('aria-invalid', 'true'); T.focus(); };
/** What stands in the way of sharing, in words, or nothing. */
const hurdle = (r: shares.Sent | null) => (r && typeof r === 'object' ? gently(r.why, r.wait) : '');
let sending = false;
/** Shared lines are offered to the server first, so a problem is said while the words are still in hand. */
async function offer(e: Entry, parent?: string): Promise<shares.Sent | null> {
  if (!connected) return 'sent'; sending = true; const trap = $<HTMLInputElement>('w-more'); label('w-share', 'Sending', 'One moment'); $('w-share').setAttribute('aria-disabled', 'true'); $('w-keep').setAttribute('aria-disabled', 'true');
  const r = await shares.send(e, parent, trap.value); trap.value = ''; label('w-share', 'Share with everyone', 'Without your name'); $('w-share').removeAttribute('aria-disabled'); $('w-keep').removeAttribute('aria-disabled'); sending = false; return r;
}
$<HTMLFormElement>('w-form').onsubmit = async (ev) => {
  ev.preventDefault(); const by = ev.submitter?.id; if (sending || (by !== 'w-share' && by !== 'w-keep')) return; const text = T.value.trim().replace(/\s+/g, ' '), share = by === 'w-share'; if (bare()) return refuse('Write a few words first'); const lang = detect(text, Lsel.value);
  if (share) { const t = trouble(text); if (t) return refuse(gently(t)); }
  if (editing) {
    const was = editing, e: Entry = { ...was, text, lang, shared: share || (was.shared && !trying) }; if (share) { const no = hurdle(await offer(e, reminder)); if (!dW.open) return void shares.withdraw(e.id); if (no) return refuse(no); }
    save(load().map((o) => (o.id === was.id ? e : o))); dW.close(); let n: Node | undefined; for (const o of [...(W?.nodes ?? []), ...shared.nodes]) if (o.id === was.id || o.id === 'k' + was.id) { o.text = text; o.lang = lang; o.shared = e.shared; if (W?.nodes.includes(o)) n = o; }
    if (n) read(n, { note: share ? shareNote(e) : 'These are your words now' }); else if (!W) showList(); if (share) follow(e.id); return;
  }
  const h = hash(text + Date.now()), e: Entry = { id: newId(), text, lang, date: Date.now(), shared: share, fromOther: false, species: 'k' + (h % 37), hue: (h >>> 7) % HUES, seed: h };
  if (share) { const r = await offer(e); if (!dW.open) return void shares.withdraw(e.id); const no = hurdle(r); if (no) return refuse(no); }
  plantLine(e); if (share) follow(e.id);
};
const shareNote = (e: Entry) => { const s = shares.shareOf(e.id); return !connected ? 'Kept on this device. This copy is not connected to the shared garden.' : s?.care ? shares.CARE : s?.state === 'sending' ? 'You seem to be offline. Your line is safe on this device, and will be sent when you are back.' : s?.state === 'up' ? 'It is in the garden now. Everyone can read it, without your name.' : 'Your line is safe. It is being checked, and then others can see it here. You can see it now, here and in Mine.'; };
async function plantLine(e: Entry) {
  const { text, shared: share } = e; writeLang = Lsel.value; flag.set('lang', writeLang); const note = share ? shareNote(e) : sync.account ? 'Kept in your garden, where only you can read it' : 'Kept on this device, where only you can read it';
  // Mirror the textarea so each letter can be measured where it stands.
  const cs = getComputedStyle(T), r = T.getBoundingClientRect(), m = el('div', '', text); Object.assign(m.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', font: cs.font, lineHeight: cs.lineHeight, padding: cs.padding, direction: cs.direction, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', visibility: 'hidden' }); body.append(m); const glyphs = lift(m); m.remove();
  const kept = save([...load(), e]), said = kept ? note : 'Here for now, but this browser is not letting us save it'; dW.close(); if (!W) { view = share ? 'shared' : 'mine'; if (share) shared.nodes.push(ofEntry(e, plan.open())); labels(); showList(); $('l-note').textContent = said; say(said); return; }
  busy = true; body.classList.add('busy'); const w = W, goal = share ? 'shared' : 'mine', moving = view !== goal ? show(goal, true) : null; $('empty').hidden = true;
  const at = share ? plan.beside((nearest() ?? { at: { u: 0, v: 0.3 } }).at) : spiral(load().length - 1, load().length), n = ofEntry(e, at); n.g = 0; n.delay = 1e9; n.rate = 1 / 4.2; w.scope = scopeOf();
  const place = async () => { if (moving) await moving; for (const o of w.nodes.filter((o) => o.id === n.id)) w.remove(o); w.add(n); w.shiftTo = -w.h * 0.215; await w.go(w.to(n, 0.8), 3000); }; const ready = place();
  if (w.reduced) await ready; else await Promise.all([ready, ritual.plant(glyphs, () => { const s = w.screen({ ...n, g: w.look === 'garden' ? 0 : 1 }); return { x: s.x, y: s.y }; }, w.look === 'sky')]);
  n.delay = 0; w.lit = n.id; await wait(w.reduced ? 100 : 3000); busy = false; body.classList.remove('busy'); labels(); read(n, { note: said, stay: true });
}

// ---------- list and about ----------
const dL = $<HTMLDialogElement>('d-list'), closeMenu = () => { $('menu-items').hidden = true; $('menu').setAttribute('aria-expanded', 'false'); };
$('menu').onclick = () => { const m = $('menu-items'); labels(); m.hidden = !m.hidden; $('menu').setAttribute('aria-expanded', String(!m.hidden)); if (!m.hidden) { halt(); m.querySelector('button:not([hidden])') && (m.querySelector('button:not([hidden])') as HTMLElement).focus({ focusVisible: false } as FocusOptions); } };
$('menu-items').onkeydown = (e) => { if (e.key === 'Escape') { closeMenu(); $('menu').focus(); } }; $('top').addEventListener('focusout', (e) => { if (e.relatedTarget && !$('top').contains(e.relatedTarget as HTMLElement)) closeMenu(); });
function showList() { closeMenu(); fillList(); if (!dL.open) dL.showModal(); } $('list').onclick = showList; $('about').onclick = () => { closeMenu(); $<HTMLDialogElement>('d-about').showModal(); };
document.querySelectorAll('dialog').forEach((d) => { d.addEventListener('click', (e) => { const r = d.getBoundingClientRect(), m = e as MouseEvent; if (e.target === d && m.detail && (m.clientX < r.left || m.clientX > r.right || m.clientY < r.top || m.clientY > r.bottom)) d.close(); }); d.querySelectorAll('[data-close]').forEach((b) => ((b as HTMLElement).onclick = () => d.close())); d.addEventListener('close', () => (idleAt = performance.now())); });
const listNote = (n: number) => (reach === 'no' && connected ? 'The shared garden is not answering just now, so this may not be everything.' : reach === 'unknown' && connected ? 'Gathering what people have shared.' : n ? 'What people have shared, without their names.' : 'Nobody has shared a line yet. Yours could be the first.');
function fillList() {
  $('keep').hidden = view !== 'mine' || !(sync.account || google); $('keep-in').hidden = !!sync.account; $('keep-out').hidden = !sync.account; $('keep-who').textContent = sync.account ? `Signed in${sync.account.email ? ' as ' + sync.account.email : ''}. Your garden is kept on each device where you sign in.` : 'Sign in with Google to keep your garden on all your devices. You never need to, to read, write or share.'; $('more').hidden = view === 'mine' || small || reach !== 'yes';
  const own = view === 'mine', items = own ? [...load()].reverse().map((e) => ({ e, p: ofEntry(e, { u: 0, v: 0 }) })) : here().filter((p) => !p.gone && !p.id.startsWith('k')).map((p) => ({ e: null, p }));
  $('l-title').textContent = own ? 'Mine' : 'All lines'; $('l-note').textContent = own ? (items.length ? `Newest first. ${sync.account ? 'Kept in your account and on this device.' : 'Kept on this device.'} Only you see this list. A line you shared says so.` : 'Nothing here yet. What you write or say me too to is kept here.') : listNote(items.filter(({ p }) => p.line).length);
  $('l-items').replaceChildren(...items.map(({ e, p }) => {
    const li = el('li'), s = tell(p, () => {}), acts = el('div', 'acts'); li.append(s.orig); if (s.tr) li.append(s.tr);
    if (!e && p.mine) li.append(el('p', 'note', ['Yours', shares.fate({ id: p.id, shared: true })].filter(Boolean).join('. ')));
    if (!p.mine) { const b = el('button', 'metoo', hasMine(p) ? 'In yours too' : 'Me too'); b.type = 'button'; b.disabled = hasMine(p); b.onclick = () => { meToo(p); b.textContent = 'In yours too'; b.setAttribute('aria-disabled', 'true'); b.onclick = null; }; acts.append(b); }
    if (s.toggle) acts.append(s.toggle);
    if (p.line) { const b = el('button', 'quiet dim', 'Report'); b.type = 'button'; b.onclick = () => openReport(p, li); acts.append(b); }
    if (e) {
      acts.prepend(el('span', 'cap-s', day(e.date))); const f = shares.fate(e) || (e.fromOther ? 'Somebody else’s words that you said me too to' : ''); if (f) li.append(el('p', 'note', f)); const no = shares.retry(e.id), ed = el('button', 'quiet', no ? 'Change and try again' : 'Edit'); ed.type = 'button'; ed.onclick = () => { dL.close(); openWrite(load().find((o) => o.id === e.id)!, undefined, no); }; acts.append(ed);
      if (shares.shareOf(e.id) && shares.standing(e.id)) { const st = el('button', 'quiet', 'Stop sharing'); st.type = 'button'; st.onclick = async () => { save(load().map((o) => (o.id === e.id ? { ...o, shared: false } : o))); const n = here().find((o) => o.id === e.id); if (n) drop(n); st.textContent = (await shares.withdraw(e.id)) ? 'No longer shared' : 'It will be taken back when you are online'; st.setAttribute('aria-disabled', 'true'); st.onclick = null; li.querySelector('.note')?.remove(); }; acts.append(st); }
      const rm = el('button', 'quiet', 'Remove'); rm.type = 'button'; rm.onblur = () => { delete rm.dataset.sure; rm.textContent = 'Remove'; };
      rm.onclick = () => { if (!rm.dataset.sure) { rm.dataset.sure = '1'; rm.textContent = 'Remove for good?'; return; } shares.withdraw(e.id); save(load().filter((o) => o.id !== e.id)); shared.nodes = shared.nodes.filter((o) => o.id !== e.id && o.id !== 'k' + e.id); shared.threads = shared.threads.filter((t) => t.to.id !== 'k' + e.id); hideCap(); if (W && view === 'mine') { W.load(mineNodes(), []); W.scope = scopeOf(); } labels(); const nx = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('button') as HTMLElement | null; li.remove(); if (nx) nx.focus(); else dL.close(); }; acts.append(rm);
    }
    li.append(acts); return li;
  }));
}

$('more').onclick = async () => { const b = $('more'); b.textContent = 'Fetching'; const l = await server.near(20); b.textContent = 'More lines'; if (!l) { $('l-note').textContent = 'The shared garden is out of reach just now. Try again in a moment.'; return; } const n = settle(l, false); if (l.length < 20 || !n) small = true; const at = $('l-items').children.length; fillList(); ($('l-items').children[at]?.querySelector('button') as HTMLElement | null)?.focus(); };

// ---------- report ----------
const dR = $<HTMLDialogElement>('d-report'); let about: Node | null = null, aboutLi: HTMLElement | null = null;
function openReport(n: Node, li: HTMLElement | null = null) { about = n; aboutLi = li; $('r-words').replaceChildren(said(n, () => {}).orig); $('r-err').textContent = ''; $<HTMLFormElement>('r-form').reset(); $('r-tr').hidden = !n.tr; halt(); dR.showModal(); }
$('report').onclick = () => { closeMenu(); if (open?.line) openReport(open); };
$<HTMLFormElement>('r-form').onsubmit = async (ev) => {
  ev.preventDefault(); const why = (dR.querySelector('input[name=why]:checked') as HTMLInputElement | null)?.value, n = about; if (!n) return; if (!why) { $('r-err').textContent = 'Choose what is wrong'; return; }
  const go = $('r-go'); go.textContent = 'Sending'; const r = await server.report(n.id, why); go.textContent = 'Send the report'; if (!r?.ok) { $('r-err').textContent = 'That could not be sent just now. Please try again.'; return; }
  dR.close(); if (why !== 'translation') { reported.push(n.id); flag.set('reported', reported.slice(-200).join(',')); if (n === open) hideCap(); drop(n); aboutLi?.remove(); } $('net').textContent = 'Thank you. We have noted it, and you will not see that line again.'; setTimeout(net, 6000);
};

// ---------- your garden on your other devices, only if you ask ----------
let google = false;
/** Something came in from another device, or left with signing out: show it as it now is. */
function refreshMine() { if (view === 'mine' && W && !busy) { hideCap(); W.load(mineNodes(), []); W.scope = scopeOf(); } const es = load(); for (const n of here()) if (n.mine && !n.id.startsWith('k') && !es.some((e) => e.id === n.id)) drop(n); if (view === 'shared') ownShared(); labels(); if (dL.open) fillList(); }
$('keep-in').onclick = async () => { $('keep-in').textContent = 'Opening Google'; if (!(await sync.signIn().catch(() => false))) $('keep-in').textContent = 'That did not work. Try again'; };
$('sign-out').onclick = async () => { const b = $('sign-out'); b.textContent = 'Saving first'; const ok = await sync.signOut().catch(() => false); b.textContent = 'Sign out'; $('keep-msg').textContent = ok ? 'Signed out. Your garden is safe in your account and no longer on this device.' : 'Your latest lines could not be saved to your account, so you are still signed in. Try again when you are online.'; };
$('forget').onclick = async () => { const b = $('forget'); if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Delete it for good?'; return; } const ok = await sync.forget().catch(() => false); delete b.dataset.sure; b.textContent = 'Delete my account'; $('keep-msg').textContent = ok ? 'Your account and everything in it are deleted. What is on this device stays here.' : 'That could not be done just now. Please try again.'; if (ok) fillList(); };
$('forget').onblur = () => { const b = $('forget'); delete b.dataset.sure; b.textContent = 'Delete my account'; };
if (connected) {
  server.watchErrors(); server.canTranslate().then((on) => (canTr = on)); sync.begin(refreshMine).catch(() => false).then(async (back) => { google = await sync.available(); if (back) { $('keep-msg').textContent = sync.account ? '' : 'Signing in did not finish. Nothing has changed.'; await show('mine'); view = 'mine'; showList(); } }); tend();
  // Every minute or so without the live connection, and rarely with it, only to be sure. Never everybody at the same moment.
  let since = 0; const round = () => setTimeout(() => { since++; if (!document.hidden && (!live?.up || since >= 10)) { since = 0; tend(); freshen(); } round(); }, 50000 + Math.random() * 20000); round();
let left = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) { left = Date.now(); return; } tend(); if (Date.now() - left > 15000) freshen(); }); setTimeout(() => { live = new server.Live(arrivals); live.watch(shares.undecided()); live.start(); }, 1200); setTimeout(net, 1000);
}

// ---------- hands ----------
const pts = new Map<number, { x: number; y: number }>(); let moved = 0, t0 = 0, track: { x: number; y: number; t: number }[] = [], onCap: HTMLElement | null = null;
const mine = (t: EventTarget | null) => t === gl || (t instanceof Element && !!t.closest('.cap .body:not(.long), .pv'));
stage.addEventListener('pointerdown', (e) => {
  if (!$('menu-items').hidden && !(e.target as Element).closest('.top')) closeMenu(); if (!W || busy || e.button || !mine(e.target)) return; onCap = e.target === gl ? null : (e.target as HTMLElement); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) { moved = 0; t0 = performance.now(); track = []; }
  W.held = true; if (e.target === gl) { gl.setPointerCapture(e.pointerId); W.stop(); } halt();
});
stage.addEventListener('pointermove', (e) => {
  if (!W) return; const p = pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && e.target === gl) gl.classList.toggle('over', !!W.pick(e.clientX, e.clientY, 26)); return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; idleAt = performance.now();
  if (pts.size === 1) { moved += Math.hypot(dx, dy); if (moved > 8) { if (onCap && !stage.hasPointerCapture(e.pointerId)) { stage.setPointerCapture(e.pointerId); W.stop(); } W.drag(dx, dy); track.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); if (track.length > 12) track.shift(); handled(); if (open && moved > 60) hideCap(); } p.x = e.clientX; p.y = e.clientY; return; }
  const mid = () => { const a = [...pts.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; }, was = mid(); p.x = e.clientX; p.y = e.clientY; const now = mid(); moved += 20; track = []; W.drag(now.x - was.x, now.y - was.y); if (was.d > 10) W.zoom(now.d / was.d, now.x, now.y); handled(); if (open) hideCap();
});
const up = (e: PointerEvent) => {
  if (!pts.delete(e.pointerId) || !W) return; idleAt = performance.now(); if (pts.size) { track = []; return; } W.held = false;
  if (moved <= 8 && e.type === 'pointerup' && performance.now() - t0 < 600) { if (onCap) return; const n = W.pick(e.clientX, e.clientY, 34); if (n && n !== open) read(n); else if (open && n !== open) closeLine(); return; }
  const a = track.find((p) => e.timeStamp - p.t < 90), b = track[track.length - 1]; if (a && b && b.t > a.t && e.timeStamp - b.t < 60) W.fling(((b.x - a.x) / (b.t - a.t)) * 1000, ((b.y - a.y) / (b.t - a.t)) * 1000);
};
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
// A drag that began on the words, or on a preview, must not also count as a tap on them.
stage.addEventListener('click', (e) => { if (onCap && moved > 8 && (e.target as Element).closest('.body, .pv, .world')) { e.stopPropagation(); e.preventDefault(); } }, true);
gl.addEventListener('wheel', (e) => { if (!W || busy) return; e.preventDefault(); halt(); handled(); if (open) hideCap(); W.stop(); if (e.ctrlKey || Math.abs(e.deltaY) >= 40) W.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY); else W.drag(-e.deltaX, -e.deltaY); }, { passive: false });
gl.addEventListener('keydown', (e) => {
  if (!W || busy) return; const k = ({ ArrowLeft: [110, 0], ArrowRight: [-110, 0], ArrowUp: [0, 110], ArrowDown: [0, -110] } as Record<string, number[]>)[e.key]; if (k) { e.preventDefault(); halt(); handled(); if (open) hideCap(); if (W.reduced) W.drag(k[0], k[1]); else W.fling(k[0] * 4, k[1] * 4); return; }
  if (e.key === '+' || e.key === '=' || e.key === '-') { halt(); W.zoom(e.key === '-' ? 0.77 : 1.3, W.w / 2, W.h / 2); } if (e.key === '0' || e.key === 'Home') { halt(); hideCap(); W.go(W.whole()); } if (e.key === 'Enter') { e.preventDefault(); if (open) return step(1); const n = nearest(); if (n) read(n, { focus: true }); }
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !document.querySelector('dialog[open]') && $('menu-items').hidden) closeLine(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { hideCap(); gl.focus(); } });
addEventListener('keydown', (e) => { if (/^(Tab|Arrow)/.test(e.key)) body.classList.add('keys'); }, true); addEventListener('pointerdown', () => body.classList.remove('keys'), true);
const vv = window.visualViewport; if (vv) { const f = () => root.style.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }

// ---------- start ----------
cap.inert = nav.inert = shut.inert = true; flag.set('seen', '1'); if (!isDemo) gather(); labels(); if (q.has('garden')) view = 'mine';
(async () => {
  try {
    if (isDemo) await demo();
    const { World } = await import('./world/world'); const w = new World($<HTMLCanvasElement>('gl')); W = w; w.reduced = mq.matches; mq.addEventListener('change', () => { w.reduced = mq.matches; halt(); });
    if (view === 'mine') { w.load(mineNodes(), []); w.scope = scopeOf(); Object.assign(w.view, w.rest(w.nodes[w.nodes.length - 1])); } else { w.load(shared.nodes, shared.threads); w.scope = scopeOf(); Object.assign(w.view, bareView()); }
    // Without a graphics chip, begin in the lighter of the two.
    const want = q.get('look') || flag.get('look') || (w.level === 4 ? 'sky' : ''); if (want === 'sky') { w.look = 'sky'; w.tilt = 1; Object.assign(w.view, w.rest()); } if (isDemo) settleIn(); measure(); w.shift = w.shiftTo; const v0 = view === 'shared' && w.vista(() => 1, room()); if (v0) Object.assign(w.view, v0); idleAt = performance.now();
    P = new Previews($('previews'), w, { open: (n) => read(n), allowed: free, frozen: () => w.paused, blocked, mark });
    w.frames.push((now) => { P!.frame(now); wander(now); if (P!.count || !here_().length || !free()) quiet = now; else if (verse && now - quiet > 6000) settleIn(); }); let quiet = performance.now();
    setTimeout(offerHint, 7000); gl.classList.add('on'); gl.tabIndex = 0; labels();
  } catch (err) { console.warn('3D is not available here, showing the list instead', err); body.classList.add('plain'); settleIn(); showList(); }
  if (import.meta.env.DEV) Object.assign(window, { mz: { get W() { return W; }, get P() { return P; }, get view() { return view; }, get shared() { return here(); }, read, show, step, roll, tend, freshen, get live() { return live; }, get open() { return open; } } });
})();
