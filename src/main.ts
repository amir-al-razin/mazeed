import './style.css';
import type { Node, Thread, World } from './world/world';
import { Plan, apart, spiral, type Spot } from './world/layout';
import { el, said } from './said';
import { Ritual, lift } from './ritual';
import { SAMPLES } from './samples';
import { LANGS, defaultLang, detect, isRtl, langOf } from './lang';
import { flag, isDemo, load, save, type Entry } from './store';
import { clamp, hash } from './util';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search), root = document.documentElement, body = document.body;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), mq = matchMedia('(prefers-reduced-motion: reduce)');
let W: World | null = null, view: 'shared' | 'mine' = 'shared', busy = false, entered = false;
const ritual = new Ritual($<HTMLCanvasElement>('fx'));
const say = (t: string) => { $('say').textContent = ''; setTimeout(() => ($('say').textContent = t), 60); };

// ---------- what is here ----------
const KINDS = 6, HUES = 7;
const node = (p: Pick<Node, 'id' | 'text' | 'lang' | 'at'> & Partial<Node>): Node => ({ kind: 0, hue: 0, seed: hash(p.id + p.text), g: 1, delay: 0, rate: 1 / 3.6, glow: 0, gain: 0, gave: 0, ...p });
const plan = new Plan(), shared = { nodes: [] as Node[], threads: [] as Thread[] };
const reserve = new Map<number, number>(); // chain -> next line still to arrive
const sample = (c: number, i: number, at: Spot): Node => { const s = SAMPLES[c][i]; return node({ id: `s${c}-${i}`, text: s.text, lang: s.lang, en: s.en, chain: c, step: i, parent: i ? `s${c}-${i - 1}` : undefined, at, kind: (c * 5 + ((c / 6) | 0)) % KINDS, hue: (hash('hue' + c) >>> 3) % HUES }); };
const ofEntry = (e: Entry, at: Spot, id = e.id): Node => node({ id, text: e.text, lang: e.lang, en: e.en, date: e.date, mine: true, shared: e.shared, fromOther: e.fromOther, at, kind: hash(e.species) % KINDS, hue: e.hue % HUES, seed: e.seed });
function buildShared() {
  SAMPLES.forEach((chain, c) => {
    const keep = Math.max(1, chain.length - (chain.length > 2 && c % 2 ? 2 : 1)); let prev: Node | null = null;
    for (let i = 0; i < keep; i++) { const n = sample(c, i, prev ? plan.beside(prev.at) : plan.open()); shared.nodes.push(n); if (prev) { shared.threads.push({ from: prev, to: n, g: 1, rate: 0.4 }); prev.gain = ++prev.gave; } prev = n; }
    if (keep < chain.length) reserve.set(c, keep);
  });
  for (const e of load().filter((e) => e.shared)) shared.nodes.push(ofEntry(e, plan.open(7)));
}
const mineNodes = () => { const es = load(); return es.map((e, i) => ofEntry(e, spiral(i, es.length))); };
const scopeOf = () => (view === 'mine' ? clamp(Math.sqrt((load().length + 3) / 90), 0.5, 1) : 1);
if (isDemo && Number(q.get('garden')) > 0) {
  const flat = SAMPLES.flat(), n = Math.min(2000, Number(q.get('garden')));
  save(Array.from({ length: n }, (_, i): Entry => { const s = flat[i % flat.length]; return { id: 'd' + i, ...s, date: Date.now() - i * 864e5 * 1.7, shared: false, fromOther: i % 4 === 0, species: 'k' + (i % 11), hue: (i * 5) % HUES, seed: hash(s.text + i) }; }));
}

// ---------- the one open line ----------
let open: Node | null = null; const cap = $('cap');
const measure = () => {
  if (W) W.shiftTo = cap.classList.contains('on') || carrying ? -W.h * 0.215 : 0; const b = cap.querySelector<HTMLElement>('.body'); if (!b) return;
  const long = b.scrollHeight > b.clientHeight + 4; b.classList.toggle('long', long); if (long) { b.tabIndex = 0; b.setAttribute('role', 'group'); b.setAttribute('aria-label', 'The words'); } else b.removeAttribute('tabindex');
};
function hideCap() { if (!cap.classList.contains('on')) return; const had = cap.contains(document.activeElement); cap.classList.remove('on'); cap.inert = true; open = null; if (W) W.lit = null; measure(); if (had) $('gl').focus({ preventScroll: true }); }
const hasMine = (p: { text: string }) => load().some((e) => e.text === p.text);
const day = (d: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
/** The words, and the two things a reader may want: Me too, and a translation. held: someone chose this line, so stay with it. */
let held = false;
function read(n: Node, o: { note?: string; stay?: boolean; focus?: boolean; drift?: boolean } = {}) {
  if (!o.drift) { halt(); wake(); } held = !o.drift; const s = said(n, measure), b = el('div', 'body'), acts = el('div', 'acts'); b.append(s.orig); if (s.tr) b.append(s.tr);
  const note = o.note ?? (n.chain !== undefined ? 'A sample line' : n.mine && n.date ? day(n.date) : ''); if (note) b.append(el('p', 'note', note));
  if (!n.mine) { const m = el('button', 'metoo', hasMine(n) ? 'In yours too' : 'Me too'); m.type = 'button'; m.disabled = hasMine(n); m.onclick = () => meToo(n, m); acts.append(m); } if (s.toggle) acts.append(s.toggle);
  open = n; seen(n); cap.className = 'cap on' + (o.drift ? '' : ' now'); cap.inert = false; cap.replaceChildren(b, acts); measure(); document.fonts.ready.then(() => open === n && measure());
  if (W) { W.lit = n.id; if (!o.stay && !o.drift) W.go(W.to(n, 0.8), 3000); }
  if (o.focus) setTimeout(() => (acts.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus({ preventScroll: true }), 80); if (!o.drift) say(n.text);
}
/** Someone is here: show the few controls for a while. */
let awakeT = 0; const wake = (ms = 5000) => { stage.classList.add('awake'); clearTimeout(awakeT); awakeT = window.setTimeout(() => { if ($('menu-items').hidden) stage.classList.remove('awake'); }, ms); };

// ---------- being carried ----------
let idleAt = 0, trip = 0, carrying = false, stops = 0, rest = 9000; const been: string[] = [];
const seen = (n: Node) => { const i = been.indexOf(n.id); if (i >= 0) been.splice(i, 1); been.push(n.id); while (been.length > Math.min(40, (W?.nodes.length ?? 2) * 0.7)) been.shift(); };
function after(n: Node | null): Node | null {
  if (!W) return null; const pool = W.nodes.filter((o) => o !== n && !o.gone && o.g > 0.3), child = n && pool.find((o) => o.parent === n.id && !been.includes(o.id)); if (child) return child;
  const fresh = pool.filter((o) => !been.includes(o.id)), from = n?.at ?? { u: 0, v: 0.25 }; return (fresh.length ? fresh : pool).sort((a, b) => apart(a.at, from) - apart(b.at, from))[0] ?? null;
}
const free = () => !busy && entered && !document.querySelector('dialog[open]') && $('menu-items').hidden;
async function carry() {
  if (!W || carrying) return; carrying = true; held = false; const me = ++trip, on = () => me === trip && free() && !W!.paused; let at: Node | null = nearest(); if (!at) { been.length = 0; at = nearest(); }
  while (on() && at) {
    const n: Node = at; if (cap.classList.contains('on')) { fadeCap(); await pausable(1700, me); if (!on()) break; }
    W.lit = n.id; seen(n); measure(); if (!(await W.go(W.to(n, 0.8), clamp(2800 + Math.min(900, off(n)) * 10, 3200, stops++ ? 8500 : 6500))) || !on()) break; await pausable(500, me); if (!on()) break;
    read(n, { drift: true }); await pausable(9000 + Math.min(11000, n.text.length * 75), me); if (!on()) break; at = after(n);
  }
  if (me === trip) carrying = false;
}
const pausable = async (ms: number, me: number) => { const end = performance.now() + ms; while (performance.now() < end && me === trip) await wait(120); };
function fadeCap() { cap.classList.remove('on'); cap.inert = true; open = null; if (W) W.lit = null; measure(); }
function halt() { trip++; carrying = false; rest = 30000; idleAt = performance.now(); }
const nearest = () => W && [...W.nodes].filter((n) => !n.gone && !been.includes(n.id)).sort((a, b) => off(a) - off(b))[0] || null;
const off = (n: Node) => { const s = W!.screen(n); return s.front ? Math.hypot(s.x - W!.w / 2, s.y - W!.h * 0.7) : 1e6; };

// ---------- arrivals: only ever in the world ----------
let nextArrival = 0;
function arrive(src: Node): Node | null { if (!W || src.chain === undefined || reserve.get(src.chain) !== (src.step ?? 0) + 1) return null; const c = src.chain, i = reserve.get(c)!; if (i + 1 < SAMPLES[c].length) reserve.set(c, i + 1); else reserve.delete(c); return growFrom(src, sample(c, i, plan.beside(src.at))); }
function growFrom(src: Node, n: Node) { n.g = 0; n.delay = 4.2; n.rate = 1 / 7; W!.add(n, src, false); return n; }
function living(now: number) {
  if (!W || !free() || view !== 'shared' || W.paused || now < nextArrival) return; nextArrival = now + 26000 + Math.random() * 20000;
  const seenNow = W.nodes.filter((n) => { const s = W!.screen(n); return s.front && s.x > 30 && s.x < W!.w - 30 && s.y > 90 && s.y < W!.h - 170; }), src = seenNow.find((n) => n !== open && n.chain !== undefined && reserve.get(n.chain) === (n.step ?? 0) + 1); if (src) arrive(src);
  // When everything has arrived, a few far ones become seeds again, out of sight, so it keeps living.
  if (reserve.size < 7) for (const n of W.nodes) { if (n.chain === undefined || !n.step || n.step !== SAMPLES[n.chain].length - 1 || seenNow.includes(n) || n === open || reserve.has(n.chain)) continue; plan.forget(n.at); W.remove(n); reserve.set(n.chain, n.step); if (reserve.size > 12) break; }
}

// ---------- me too ----------
const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function meToo(n: Node, btn?: HTMLButtonElement) {
  if (hasMine(n)) return; const e: Entry = { id: newId(), text: n.text, lang: n.lang, en: n.en, date: Date.now(), shared: false, fromOther: true, species: 'k' + n.kind, hue: n.hue, seed: hash(n.text + Date.now()) }, kept = save([...load(), e]);
  if (W && view === 'shared') { const k = growFrom(n, node({ ...ofEntry(e, plan.beside(n.at), 'k' + e.id), kind: n.kind, parent: n.id })); if (btn && open === n) { const mid = { at: { u: n.at.u * 0.72 + k.at.u * 0.28, v: n.at.v * 0.72 + k.at.v * 0.28 } } as Node, to = W.to(mid, 0.3); W.go(to, 5000); } }
  if (btn) { cap.querySelector('.note')?.remove(); cap.querySelector('.body')!.append(el('p', 'note', kept ? 'Growing among yours too' : 'Here for now, but this browser is not letting us save it')); btn.textContent = 'Say it in my words'; btn.classList.add('done'); btn.onclick = () => openWrite(e); measure(); const b = cap.querySelector('.body')!; b.scrollTop = b.scrollHeight; }
  say('Growing among yours too');
}

// ---------- yours, everyone's, garden, sky ----------
function labels() {
  $('turn').textContent = W?.look === 'sky' ? 'Look down to the garden' : 'Look up to the sky'; $('own').textContent = view === 'shared' ? 'Only mine' : 'Everyone’s'; $('pause').textContent = W?.paused ? 'Let it move' : 'Stay still';
  $('pause').hidden = !!W?.reduced; $('empty').hidden = !(view === 'mine' && !load().length && entered);
}
async function show(v: 'shared' | 'mine', keepCam = false) {
  if (v === view) return; halt(); hideCap(); view = v; labels(); if (!W) return; const w = W;
  for (const n of w.nodes) { n.gone = true; n.rate = 2.6; n.delay = 0; } const old = w.nodes, ths = w.threads; if (v === 'mine') { shared.nodes = [...old]; shared.threads = [...ths]; }
  await wait(w.reduced ? 0 : 460); if (view !== v) return; const nodes = v === 'mine' ? mineNodes() : shared.nodes, threads = v === 'mine' ? [] : shared.threads;
  nodes.forEach((n) => { n.gone = false; n.g = w.reduced ? 1 : 0; n.rate = 0.75; n.delay = Math.random() * 0.7; }); w.load(nodes, threads); w.scope = scopeOf(); if (!keepCam) w.go(w.whole(), 1500); idleAt = performance.now() + 2000;
}
$('own').onclick = () => { closeMenu(); if (busy) return; if (!W) { view = view === 'shared' ? 'mine' : 'shared'; labels(); return showList(); } show(view === 'shared' ? 'mine' : 'shared'); };
$('turn').onclick = () => { closeMenu(); if (!W || busy) return; const keep = open; halt(); W.turnTo(W.look === 'garden' ? 'sky' : 'garden', keep); flag.set('look', W.look); labels(); };
$('whole').onclick = () => { closeMenu(); if (!W || busy) return; halt(); hideCap(); W.go(W.whole(), 4000); };
$('next').onclick = () => { closeMenu(); if (!W || busy) return; const t = after(open); if (t) read(t, { focus: true }); };
$('pause').onclick = () => { closeMenu(); if (!W) return; W.paused = !W.paused; halt(); if (!W.paused) rest = 600; labels(); };

// ---------- opening ----------
function enter(quick = false) {
  if (entered) return; entered = true; flag.set('seen', '1'); $('opening').classList.add('gone'); $('opening').inert = true; body.classList.remove('pre'); $('gl').tabIndex = 0; labels(); if (!W) { if (body.classList.contains('plain')) showList(); return; }
  W.enter(); rest = quick ? 3500 : 2600; idleAt = performance.now(); nextArrival = performance.now() + 30000; wake(quick ? 5000 : 14000); if (W.reduced) { const n = nearest(); if (n) read(n); } if (!quick) $('gl').focus({ preventScroll: true, focusVisible: false } as FocusOptions);
}
$('enter').onclick = () => enter();

// ---------- write ----------
const dW = $<HTMLDialogElement>('d-write'), T = $<HTMLTextAreaElement>('w-text'), Lsel = $<HTMLSelectElement>('w-lang');
let editing: Entry | null = null, writeLang = flag.get('lang') || defaultLang();
for (const l of LANGS) { const o = el('option', '', l.own); o.value = l.code; if (l.code !== 'und') o.lang = l.code; Lsel.append(o); }
const bare = () => !T.value.trim() || LANGS.some((l) => l.opening.trim() === T.value.trim());
const dress = () => {
  const code = detect(T.value, Lsel.value); T.lang = code === 'und' ? '' : code; T.dir = T.value.trim() ? (isRtl(T.value) ? 'rtl' : 'ltr') : ['ar', 'ur'].includes(Lsel.value) ? 'rtl' : 'ltr'; if (code !== Lsel.value && !bare()) Lsel.value = code;
  const left = 280 - [...T.value].length; $('w-count').textContent = left <= 60 ? `${left} left` : ''; if (!CSS.supports('field-sizing', 'content')) { T.style.height = 'auto'; T.style.height = T.scrollHeight + 'px'; }
};
Lsel.onchange = () => { const b = bare(); writeLang = Lsel.value; flag.set('lang', writeLang); if (b) T.value = langOf(writeLang).opening; dress(); T.focus(); T.setSelectionRange(T.value.length, T.value.length); };
T.oninput = () => { T.value = T.value.replace(/\n+/g, ' '); $('w-err').textContent = ''; T.removeAttribute('aria-invalid'); dress(); };
T.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $<HTMLFormElement>('w-form').requestSubmit(); } };
const who = () => (document.querySelector('input[name=who]:checked') as HTMLInputElement).value;
const whoNote = () => { $('w-note').textContent = who() === 'shared' ? 'In the real app, someone checks each shared line before it appears. For now, nothing leaves this device.' : 'It stays on this device, where only you can read it.'; };
document.querySelectorAll('input[name=who]').forEach((i) => ((i as HTMLInputElement).onchange = whoNote));
function openWrite(edit: Entry | null = null) {
  if (busy) return; halt(); editing = edit; if (!edit) hideCap(); T.value = edit ? edit.text : langOf(writeLang).opening; Lsel.value = edit ? edit.lang : writeLang; $('w-title').textContent = edit ? 'Say it in your own words' : 'What are you grateful to Allah for?'; $('w-go').textContent = edit ? 'Keep these words' : W?.look === 'sky' ? 'Send it up' : 'Plant it';
  dW.querySelector('fieldset')!.hidden = !!edit; $('w-err').textContent = ''; (document.querySelector('input[name=who][value=private]') as HTMLInputElement).checked = true; whoNote(); if (edit) $('w-note').textContent = 'This changes your own line. The one that reminded you stays as it is.';
  dW.showModal(); dress(); T.focus(); if (edit) T.select(); else T.setSelectionRange(T.value.length, T.value.length);
}
$('write').onclick = () => openWrite();
$<HTMLFormElement>('w-form').onsubmit = (ev) => {
  ev.preventDefault(); const text = T.value.trim().replace(/\s+/g, ' '); if (bare()) { $('w-err').textContent = 'Write a few words first'; T.setAttribute('aria-invalid', 'true'); T.focus(); return; } const lang = detect(text, Lsel.value);
  if (editing) { const id = editing.id, same = text === editing.text; save(load().map((e) => (e.id === id ? { ...e, text, lang, en: same ? e.en : undefined } : e))); dW.close(); let n: Node | undefined; for (const o of [...(W?.nodes ?? []), ...shared.nodes]) if (o.id === id || o.id === 'k' + id) { o.text = text; o.lang = lang; if (!same) o.en = undefined; if (W?.nodes.includes(o)) n = o; } if (n) read(n, { note: 'These are your words now' }); return; }
  plantLine(text, lang, who() === 'shared');
};
async function plantLine(text: string, lang: string, share: boolean) {
  writeLang = Lsel.value; flag.set('lang', writeLang); const h = hash(text + Date.now()), e: Entry = { id: newId(), text, lang, date: Date.now(), shared: share, fromOther: false, species: 'k' + (h % 37), hue: (h >>> 7) % HUES, seed: h }, note = share ? 'In the real app, it would be checked before others see it. For now, only you do.' : 'Kept on this device, where only you can read it';
  // Mirror the textarea so each letter can be measured where it stands.
  const cs = getComputedStyle(T), r = T.getBoundingClientRect(), m = el('div', '', text); Object.assign(m.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', font: cs.font, lineHeight: cs.lineHeight, padding: cs.padding, direction: cs.direction, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', visibility: 'hidden' }); body.append(m); const glyphs = lift(m); m.remove();
  const kept = save([...load(), e]), said = kept ? note : 'Here for now, but this browser is not letting us save it'; dW.close(); if (!W) { view = share ? 'shared' : 'mine'; if (share) shared.nodes.push(ofEntry(e, plan.open())); labels(); showList(); return; }
  busy = true; body.classList.add('busy'); const w = W, goal = share ? 'shared' : 'mine', moving = view !== goal ? show(goal, true) : null; $('empty').hidden = true;
  const at = share ? plan.beside((nearest() ?? { at: { u: 0, v: 0.3 } }).at) : spiral(load().length - 1, load().length), n = ofEntry(e, at); n.g = 0; n.delay = 1e9; n.rate = 1 / 4.2; w.scope = scopeOf();
  const place = async () => { if (moving) await moving; for (const o of w.nodes.filter((o) => o.id === n.id)) w.remove(o); w.add(n); w.shiftTo = -w.h * 0.215; await w.go(w.to(n, 0.8), 3000); }; const ready = place();
  if (w.reduced) await ready; else await Promise.all([ready, ritual.plant(glyphs, () => { const s = w.screen({ ...n, g: w.look === 'garden' ? 0 : 1 }); return { x: s.x, y: s.y }; }, w.look === 'sky')]);
  n.delay = 0; w.lit = n.id; if (share) shared.nodes = w.nodes; await wait(w.reduced ? 100 : 3600); busy = false; body.classList.remove('busy'); labels(); read(n, { note: said, stay: true });
}

// ---------- list and about ----------
const dL = $<HTMLDialogElement>('d-list'), closeMenu = () => { $('menu-items').hidden = true; $('menu').setAttribute('aria-expanded', 'false'); wake(3000); };
$('menu').onclick = () => { const m = $('menu-items'); m.hidden = !m.hidden; $('menu').setAttribute('aria-expanded', String(!m.hidden)); if (!m.hidden) { halt(); m.querySelector('button')!.focus({ focusVisible: false } as FocusOptions); } };
$('menu-items').onkeydown = (e) => { if (e.key === 'Escape') { closeMenu(); $('menu').focus(); } }; $('top').addEventListener('focusout', (e) => { if (e.relatedTarget && !$('top').contains(e.relatedTarget as HTMLElement)) closeMenu(); });
function showList() { closeMenu(); fillList(); if (!dL.open) dL.showModal(); } $('list').onclick = showList; $('about').onclick = () => { closeMenu(); $<HTMLDialogElement>('d-about').showModal(); };
document.querySelectorAll('dialog').forEach((d) => { d.addEventListener('click', (e) => { const r = d.getBoundingClientRect(), m = e as MouseEvent; if (e.target === d && m.detail && (m.clientX < r.left || m.clientX > r.right || m.clientY < r.top || m.clientY > r.bottom)) d.close(); }); d.querySelectorAll('[data-close]').forEach((b) => ((b as HTMLElement).onclick = () => d.close())); d.addEventListener('close', () => (idleAt = performance.now())); });
function fillList() {
  const own = view === 'mine', items = own ? [...load()].reverse().map((e) => ({ e, p: ofEntry(e, { u: 0, v: 0 }) })) : (W ? W.nodes : shared.nodes).filter((p) => !p.gone && !p.id.startsWith('k')).map((p) => ({ e: null, p }));
  $('l-title').textContent = own ? 'Yours' : 'Everyone’s'; $('l-note').textContent = own ? (items.length ? 'Newest first. Kept in this browser.' : 'Nothing here yet. What you write or say me too to is kept here, in this browser.') : 'Samples written for this prototype.';
  $('l-items').replaceChildren(...items.map(({ e, p }) => {
    const li = el('li'), s = said(p, () => {}), acts = el('div', 'acts'); li.append(s.orig); if (s.tr) li.append(s.tr);
    if (!p.mine) { const b = el('button', 'metoo', hasMine(p) ? 'In yours too' : 'Me too'); b.type = 'button'; b.disabled = hasMine(p); b.onclick = () => { meToo(p); b.textContent = 'In yours too'; b.setAttribute('aria-disabled', 'true'); b.onclick = null; }; acts.append(b); }
    if (s.toggle) acts.append(s.toggle);
    if (e) {
      acts.prepend(el('span', 'cap-s', day(e.date) + (e.shared ? ', shared' : ''))); const ed = el('button', 'quiet', 'Edit'); ed.type = 'button'; ed.onclick = () => { dL.close(); openWrite(load().find((o) => o.id === e.id)!); }; acts.append(ed);
      const rm = el('button', 'quiet', 'Remove'); rm.type = 'button'; rm.onblur = () => { delete rm.dataset.sure; rm.textContent = 'Remove'; };
      rm.onclick = () => { if (!rm.dataset.sure) { rm.dataset.sure = '1'; rm.textContent = 'Remove for good?'; return; } save(load().filter((o) => o.id !== e.id)); shared.nodes = shared.nodes.filter((o) => o.id !== e.id && o.id !== 'k' + e.id); shared.threads = shared.threads.filter((t) => t.to.id !== 'k' + e.id); hideCap(); if (W && view === 'mine') { W.load(mineNodes(), []); W.scope = scopeOf(); } labels(); const nx = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('button') as HTMLElement | null; li.remove(); if (nx) nx.focus(); else dL.close(); }; acts.append(rm);
    }
    li.append(acts); return li;
  }));
}

// ---------- hands ----------
const stage = $('world'), gl = $('gl'), pts = new Map<number, { x: number; y: number }>(); let moved = 0, t0 = 0, track: { x: number; y: number; t: number }[] = [], onCap: HTMLElement | null = null, wasAwake = false;
const mine = (t: EventTarget | null) => t === gl || (t instanceof Element && !!t.closest('.cap .body:not(.long)'));
stage.addEventListener('pointerdown', (e) => {
  if (!$('menu-items').hidden && !(e.target as Element).closest('.top')) closeMenu(); if (!W || !entered || busy || e.button || !mine(e.target)) return; onCap = e.target === gl ? null : (e.target as HTMLElement); wasAwake = stage.classList.contains('awake'); wake(); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) { moved = 0; t0 = performance.now(); track = []; }
  W.held = true; if (e.target === gl) { gl.setPointerCapture(e.pointerId); W.stop(); if (carrying) { trip++; carrying = false; } } rest = open ? 30000 : 3500; idleAt = performance.now();
});
stage.addEventListener('pointermove', (e) => {
  if (!W) return; const p = pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && entered) wake(4000); if (e.pointerType === 'mouse' && e.target === gl) gl.classList.toggle('over', entered && !!W.pick(e.clientX, e.clientY, 26)); return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; idleAt = performance.now();
  if (pts.size === 1) { moved += Math.hypot(dx, dy); if (moved > 8) { if (onCap && !stage.hasPointerCapture(e.pointerId)) { stage.setPointerCapture(e.pointerId); trip++; carrying = false; W.stop(); } W.drag(dx, dy); track.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); if (track.length > 12) track.shift(); if (open && moved > 60) { fadeCap(); rest = 3500; } } p.x = e.clientX; p.y = e.clientY; return; }
  const mid = () => { const a = [...pts.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; }, was = mid(); p.x = e.clientX; p.y = e.clientY; const now = mid(); moved += 20; track = []; W.drag(now.x - was.x, now.y - was.y); if (was.d > 10) W.zoom(now.d / was.d, now.x, now.y); if (open) { fadeCap(); rest = 3500; }
});
const up = (e: PointerEvent) => {
  if (!pts.delete(e.pointerId) || !W) return; idleAt = performance.now(); if (pts.size) { track = []; return; } W.held = false;
  if (moved <= 8 && e.type === 'pointerup' && performance.now() - t0 < 600) { if (onCap) return; const n = W.pick(e.clientX, e.clientY, 34); if (n && n !== open) read(n); else if (open && !held) { held = true; rest = 30000; } else if (open && wasAwake) hideCap(), (rest = 6000); else if (!open) rest = 1200; return; }
  const a = track.find((p) => e.timeStamp - p.t < 90), b = track[track.length - 1]; if (a && b && b.t > a.t && e.timeStamp - b.t < 60) W.fling(((b.x - a.x) / (b.t - a.t)) * 1000, ((b.y - a.y) / (b.t - a.t)) * 1000);
};
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
// A drag that began on the words must not also count as a tap on them.
stage.addEventListener('click', (e) => { if (onCap && moved > 8 && (e.target as Element).closest('.body')) { e.stopPropagation(); e.preventDefault(); } }, true);
gl.addEventListener('wheel', (e) => { if (!W || !entered || busy) return; e.preventDefault(); halt(); if (open) fadeCap(); rest = 3500; W.stop(); if (e.ctrlKey || Math.abs(e.deltaY) >= 40) W.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY); else W.drag(-e.deltaX, -e.deltaY); }, { passive: false });
gl.addEventListener('keydown', (e) => {
  if (!W || busy || !entered) return; const k = ({ ArrowLeft: [110, 0], ArrowRight: [-110, 0], ArrowUp: [0, 110], ArrowDown: [0, -110] } as Record<string, number[]>)[e.key]; if (k) { e.preventDefault(); halt(); if (open) fadeCap(); rest = 3500; if (W.reduced) W.drag(k[0], k[1]); else W.fling(k[0] * 4, k[1] * 4); return; }
  if (e.key === '+' || e.key === '=' || e.key === '-') { halt(); W.zoom(e.key === '-' ? 0.77 : 1.3, W.w / 2, W.h / 2); } if (e.key === '0' || e.key === 'Home') { halt(); hideCap(); W.go(W.whole()); } if (e.key === 'Enter') { e.preventDefault(); const n = open ? after(open) : nearest(); if (n) read(n, { focus: true }); } if (e.key === 'Escape') { halt(); hideCap(); }
});
cap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { hideCap(); gl.focus(); } });
addEventListener('keydown', (e) => { if (entered) wake(9000); if (/^(Tab|Arrow)/.test(e.key)) body.classList.add('keys'); }, true); addEventListener('pointerdown', () => body.classList.remove('keys'), true);
const vv = window.visualViewport; if (vv) { const f = () => root.style.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }

// ---------- start ----------
body.classList.add('pre'); cap.inert = true; buildShared(); labels(); if (q.has('garden')) view = 'mine';
(async () => {
  try {
    const { World } = await import('./world/world'), w = new World($<HTMLCanvasElement>('gl')); W = w; w.reduced = mq.matches; mq.addEventListener('change', () => { w.reduced = mq.matches; halt(); });
    if (view === 'mine') { w.load(mineNodes(), []); w.scope = scopeOf(); Object.assign(w.view, w.whole()); } else w.load(shared.nodes, shared.threads);
    // Without a graphics chip, begin in the lighter of the two.
    const want = q.get('look') || flag.get('look') || (w.level === 4 ? 'sky' : ''); if (want === 'sky') { w.look = 'sky'; w.tilt = 1; Object.assign(w.view, w.whole()); }
    w.frames.push((now) => { living(now); if (entered && !carrying && !w.reduced && !w.paused && free() && !w.held && now - idleAt > rest && w.nodes.length && !cap.querySelector(':focus-visible')) carry(); });
    gl.classList.add('on'); if (q.has('garden') || entered) { entered = false; enter(true); w.opening = 0; } labels();
  } catch (err) { console.warn('3D is not available here, showing the list instead', err); body.classList.add('plain'); if (q.has('garden') || entered) { entered = false; enter(true); } }
  if (import.meta.env.DEV) Object.assign(window, { mz: { get W() { return W; }, read, show, reserve, arrive, carry, get open() { return open; }, } });
})();
