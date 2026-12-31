import './style.css';
import { Scene, type Plant, type World } from './scene';
import { Words, el, said } from './words';
import { Ritual, lift } from './ritual';
import { rootVine } from './ground';
import { SAMPLES } from './samples';
import { SPECIES, colourCount, accentOf, type Species } from './plants';
import { LANGS, defaultLang, detect, isRtl, langOf } from './lang';
import { lightForHour, type LightName } from './light';
import { flag, isDemo, load, save, type Entry } from './store';
import { hash, rng } from './util';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search);
const painting = $('painting'), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const scene = new Scene(painting, $<HTMLCanvasElement>('ground'), $<HTMLCanvasElement>('plants'));
const words = new Words(scene, $('words')), ritual = new Ritual(scene, $<HTMLCanvasElement>('fx'));

const mq = matchMedia('(prefers-reduced-motion: reduce)');
const applyMotion = () => { scene.reduced = mq.matches; $('pause').hidden = false; scene.redraw(); };
mq.addEventListener('change', applyMotion); applyMotion();

// ---------- light ----------
const LIGHT_NAMES: [string, string][] = [['auto', 'Follow my clock'], ['dawn', 'Dawn'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']];
let lightPref = q.get('light') || flag.get('light') || 'auto';
function applyLight() {
  const name = (lightPref === 'auto' || !['dawn', 'day', 'dusk', 'night'].includes(lightPref) ? lightForHour(new Date().getHours()) : lightPref) as LightName;
  if (document.documentElement.dataset.light === name && scene.lightName === name && document.body.style.getPropertyValue('--flecks')) return;
  document.documentElement.dataset.light = name; scene.setLight(name);
  // Gold-flecked margins, as on album pages.
  const R = rng(9), dark = name === 'dusk' || name === 'night'; let s = '';
  for (let i = 0; i < 46; i++) { const x = R() * 320, y = R() * 320, a = R() * 90, z = 0.8 + R() * 2; s += `<path d="M${x} ${y}l${z} ${-z * 0.6} ${z * 0.7} ${z} ${-z} ${z * 0.8}z" transform="rotate(${a} ${x} ${y})"/>`; }
  document.body.style.setProperty('--flecks', `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" fill="${dark ? '#c8943a' : '#b87a2b'}" fill-opacity="${dark ? 0.7 : 0.6}">${s}</svg>`)}")`);
  document.querySelector('meta[name=theme-color]')!.setAttribute('content', getComputedStyle(document.body).backgroundColor);
}
function setLight(v: string) {
  lightPref = v; flag.set('light', v);
  if ('startViewTransition' in document && !scene.reduced) (document as any).startViewTransition(async () => { applyLight(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }); else applyLight();
}
applyLight(); setInterval(() => lightPref === 'auto' && applyLight(), 60000);
for (const [v, label] of LIGHT_NAMES) { const l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'light'; i.value = v; i.checked = v === lightPref; i.onchange = () => setLight(v); l.append(i, el('span', '', label)); $('lights').append(l); }

// ---------- the two gardens ----------
const shared: World = { name: 'shared', plants: [], vines: [], cam: { x: 0, y: 40, z: 1 }, hw: 570, hh: 450 };
const mine: World = { name: 'mine', plants: [], vines: [], cam: { x: 0, y: 0, z: 1 }, hw: 400, hh: 400 };
const HERBS_ONLY = SPECIES.filter((s) => !['almond', 'cypress', 'pomegranate'].includes(s));
const make = (p: Partial<Plant> & Pick<Plant, 'id' | 'look' | 'x' | 'y' | 'text' | 'lang'>): Plant => ({ g: 1, gx: 1, rise: 1, imp: 0, vel: 0, ...p });

const reserve = new Map<number, number>(); // chain -> next line still to arrive
const chainLook = (c: number) => { const R = rng(c * 71 + 5), tree = c % 6 === 1; return { species: (tree ? (['almond', 'cypress', 'pomegranate'] as Species[])[((c / 6) | 0) % 3] : HERBS_ONLY[(c * 7) % HERBS_ONLY.length]) as Species, hue: Math.floor(R() * 5) }; };
function samplePlant(c: number, i: number, at: { x: number; y: number }): Plant {
  const s = SAMPLES[c][i], k = chainLook(c);
  return make({ id: `s${c}-${i}`, text: s.text, lang: s.lang, en: s.en, chain: c, step: i, x: at.x, y: at.y, parent: i ? `s${c}-${i - 1}` : undefined, look: { ...k, hue: k.hue % colourCount(k.species), seed: hash(s.text), extra: 0 } });
}
function buildShared() {
  scene.setWorld(shared); const R = rng(2024);
  SAMPLES.forEach((chain, c) => {
    const keep = Math.max(1, chain.length - (chain.length > 2 && c % 2 ? 2 : 1));
    let best = { x: 0, y: 0 }, bd = -1;
    for (let t = 0; t < 90; t++) { const x = (R() * 2 - 1) * 515, y = (R() * 2 - 1) * 420; if (!scene.free(x, y, 66, c % 6 === 1)) continue; const d = Math.min(900, ...shared.plants.map((p) => Math.hypot(p.x - x, (p.y - y) * 1.3))) - Math.hypot(x, y) * 0.1; if (d > bd) { bd = d; best = { x, y }; } }
    let prev: Plant | null = null;
    for (let i = 0; i < keep; i++) { const at = prev ? scene.spotNear(prev.x, prev.y, 80, 66, c % 6 === 1) : best, p = samplePlant(c, i, at); shared.plants.push(p); if (prev) { prev.look.extra++; scene.link(prev, p, false); } prev = p; }
    if (keep < chain.length) reserve.set(c, keep);
  });
  for (const e of load().filter((e) => e.shared)) { const at = scene.spotNear(0, 170, 0, 66); shared.plants.push(make({ ...plantOf(e), ...at })); }
  shared.plants.sort((a, b) => a.y - b.y);
}
const plantOf = (e: Entry): Plant => make({ id: e.id, text: e.text, lang: e.lang, en: e.en, date: e.date, mine: true, shared: e.shared, fromOther: e.fromOther, x: 0, y: 0, look: { species: e.species, hue: e.hue, seed: e.seed, extra: 0 } });
let mineRing = 0; // how far out the sunflower spiral has already been filled
function mineSpot() {
  if (!mine.plants.length) { mineRing = 0; return { x: -70, y: 138 }; }
  for (let i = mineRing; i < 40000; i++) {
    const a = i * 2.39996 + 0.9, r = 126 + 7 * Math.sqrt(i), x = Math.cos(a) * r, y = Math.sin(a) * r * 0.88;
    if (scene.free(x, y, 72)) { mineRing = Math.max(0, i - 60); return { x, y }; }
  }
  return { x: 0, y: 200 };
}
function fitMine() {
  const r = Math.max(210, ...mine.plants.map((p) => Math.max(Math.abs(p.x) + 90, Math.abs(p.y) + 90)));
  mine.hw = Math.max(r, scene.w / 2 / scene.base); mine.hh = Math.max(r, scene.h / 2 / scene.base);
}
function addMine(e: Entry, animate: boolean) {
  mine.hw = mine.hh = 1400; const at = mineSpot(), p = { ...plantOf(e), ...at };
  const near = mine.plants.reduce<Plant | null>((b, o) => (!b || Math.hypot(o.x - p.x, o.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? o : b), null);
  if (!animate) { mine.plants.push(p); mine.plants.sort((a, b) => a.y - b.y); }
  fitMine(); return { p, near };
}
function buildMine() {
  scene.setWorld(mine); mine.plants = []; mine.vines = []; mineRing = 0;
  for (const e of load()) { const { p, near } = addMine(e, false); if (near && Math.hypot(near.x - p.x, near.y - p.y) < 190) scene.link(near, p, false); }
}
if (isDemo && Number(q.get('garden')) > 0) {
  const flat = SAMPLES.flat(), n = Math.min(400, Number(q.get('garden')));
  save(Array.from({ length: n }, (_, i): Entry => { const s = flat[i % flat.length], sp = i % 9 === 4 ? (['almond', 'pomegranate', 'cypress'] as Species[])[i % 3] : HERBS_ONLY[(i * 3) % HERBS_ONLY.length]; return { id: 'd' + i, ...s, date: Date.now() - i * 864e5 * 1.7, shared: false, fromOther: i % 4 === 0, species: sp, hue: (i * 5) % colourCount(sp), seed: hash(s.text + i) }; }));
}

let view: 'shared' | 'mine' = 'shared', busy = false, entered = false;
function captions() {
  $('caption').textContent = view === 'shared' ? 'Other people’s lines are samples for this prototype' : isDemo ? 'A temporary garden for reviewing' : 'Kept in this browser, where only you can see it';
  $('walk').textContent = view === 'shared' ? 'Walk on' : 'Remind me'; $('walk').hidden = view === 'mine' && !mine.plants.length;
  $('list').hidden = view === 'mine' && !mine.plants.length;
  $('empty').hidden = !(view === 'mine' && !mine.plants.length);
  for (const v of ['shared', 'mine'] as const) $('tab-' + v).toggleAttribute('aria-current', false), v === view && $('tab-' + v).setAttribute('aria-current', 'page');
}
async function show(v: 'shared' | 'mine', opts: { rise?: boolean } = {}) {
  if (v === view) return; words.clear(); hush(); if (!entered) enter(true);
  const dir = v === 'mine' ? 1 : -1, o = { duration: 260, easing: 'ease-in', fill: 'forwards' as const };
  if (!scene.reduced) await painting.animate([{ opacity: 1 }, { opacity: 0.0 }], o).finished;
  view = v; if (v === 'mine') buildMine(); else { scene.setWorld(shared); }
  if (v === 'mine') { mine.cam = scene.clampCam({ x: 0, y: mine.plants.length ? 20 : 60, z: 1 }); }
  if (opts.rise !== false) scene.riseAll({ x: scene.world.cam.x, y: scene.world.cam.y }, 1.1);
  captions(); painting.getAnimations().forEach((a) => a.cancel());
  if (!scene.reduced) painting.animate([{ opacity: 0, translate: `${dir * 14}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.22,.7,.25,1)' });
  nextAt = performance.now() + 2600;
}
$('tab-shared').onclick = () => !busy && show('shared'); $('tab-mine').onclick = () => !busy && show('mine');

// ---------- opening ----------
function enter(quick = false) {
  if (entered) return; entered = true; flag.set('seen', '1'); const o = $('opening');
  const inside = scene.clearing; o.classList.add('gone'); setTimeout(() => (o.hidden = true), 520);
  if (inside) { const now = performance.now(); for (const p of shared.plants) { const s = scene.toScreen(p.x, p.y); if (s.x > inside.x - 40 && s.x < inside.x + inside.w + 40 && s.y > inside.y && s.y < inside.y + inside.h + 150 && !scene.reduced) { p.rise = 0; p.riseAt = now + 200 + Math.abs(s.y - scene.h / 2) * 1.6; } } }
  scene.clearing = null; scene.redraw(); if (!quick) { scene.glide(-40, 70, 1, 2600); painting.focus({ preventScroll: true }); }
  nextAt = performance.now() + (quick ? 1600 : 2400);
}
$('enter').onclick = () => enter();
function clearingFromPage() { if (entered) return; const a = $('opening').getBoundingClientRect(), b = painting.getBoundingClientRect(); scene.clearing = { x: a.left - b.left - 8, y: a.top - b.top - 40, w: a.width + 16, h: Math.max(a.height + 6 - 44, $('enter').getBoundingClientRect().bottom - a.top + 52) }; scene.redraw(); }

// ---------- the living garden ----------
let nextAt = Infinity, beat = 0;
const anyDialog = () => !!document.querySelector('dialog[open]');
function arrive(): boolean {
  const open = words.list.filter((w) => !w.leaving).map((w) => w.plant);
  const cand = [...open, ...shared.plants.filter((p) => scene.inView(p, 40))].filter((p) => p.chain !== undefined && p.step !== undefined && reserve.get(p.chain) === p.step + 1);
  for (const src of cand.slice(0, 8)) {
    const at = scene.spotNear(src.x, src.y, 92, 62), s = scene.toScreen(at.x, at.y);
    if (s.x < 40 || s.x > scene.w - 40 || s.y < 150 || s.y > scene.h - 20) continue;
    const c = src.chain!, i = reserve.get(c)!; growFrom(src, samplePlant(c, i, at), true);
    if (i + 1 < SAMPLES[c].length) reserve.set(c, i + 1); else reserve.delete(c);
    return true;
  }
  return false;
}
/** The heart of it: a vine leaves one plant, and where it ends another grows. */
function growFrom(src: Plant, p: Plant, speak: boolean) {
  scene.link(src, p); scene.sprout(p, 1700, 3600); scene.increase(src); const w = scene.world;
  setTimeout(() => { if (scene.world === w) { scene.ring(p.x, p.y); scene.impulse(p.x, p.y, 0.4); } }, 1650);
  setTimeout(() => { if (speak && scene.world === w && !anyDialog() && !busy) words.open(p); }, scene.reduced ? 300 : 4500);
}
/** When every line has arrived, some far plants go back to being seeds, out of sight, so the garden keeps living. */
function recycle() {
  if (reserve.size > 6) return;
  for (const p of shared.plants) {
    if (p.chain === undefined || !p.step || p.step !== SAMPLES[p.chain].length - 1 || scene.inView(p, -160)) continue;
    shared.plants = shared.plants.filter((o) => o !== p); shared.vines = shared.vines.filter((v) => v.to !== p.id); reserve.set(p.chain, p.step);
    const par = shared.plants.find((o) => o.id === p.parent); if (par) { par.look = { ...par.look, extra: Math.max(0, par.look.extra - 1) }; par.sprite = undefined; }
    if (reserve.size > 12) return;
  }
}
scene.onFrame.push((now) => {
  if (now < nextAt || view !== 'shared' || scene.paused || busy || !entered || anyDialog() || scene.gliding) return;
  beat++; const open = words.list.filter((w) => !w.leaving).length;
  if (beat % 5 === 0) recycle();
  if (beat % 2 === 0 && arrive()) { nextAt = now + 8200; return; }
  if (open < words.max) { const pick = shared.plants.filter((p) => !p.mine && !spoken.includes(p.id) && words.roomFor(p)); const p = pick[Math.floor(Math.random() * pick.length)]; if (p) { words.open(p); spoken.push(p.id); if (spoken.length > 24) spoken.shift(); } else if (spoken.length) spoken.shift(); }
  nextAt = now + 4600;
});
const spoken: string[] = [];

/** Open a line, and lower the view if its words would cover the plant they belong to. */
function tell(p: Plant, o: { pinned?: boolean; note?: string }) {
  const w = words.open(p, o), short = w.h + 40 - scene.head(p).y;
  if (w.dy <= -w.h && short > 6) { const c = scene.world.cam; scene.glide(c.x, c.y - Math.min(short, scene.h * 0.45) / scene.zoom(), c.z, 700); }
  return w;
}

// ---------- me too ----------
const hasMine = (p: { text: string }) => load().some((e) => e.text === p.text); words.hasMine = hasMine;
const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function meToo(p: Plant, btn?: HTMLButtonElement) {
  if (hasMine(p)) return;
  const e: Entry = { id: newId(), text: p.text, lang: p.lang, en: p.en, date: Date.now(), shared: false, fromOther: true, species: p.look.species, hue: p.look.hue, seed: hash(p.text + Date.now()) };
  const kept = save([...load(), e]);
  if (btn) { // say so in the words themselves, so nothing covers the ground where it is growing
    btn.closest('.acts')!.before(el('p', 'cap note', 'Growing in your garden too')); btn.textContent = 'Say it in my words'; btn.classList.add('done'); btn.onclick = () => openWrite(e); words.reshape(p);
  }
  if (view === 'shared') {
    const at = scene.spotNear(p.x, p.y, 84, 58);
    growFrom(p, make({ id: 'k' + e.id, text: p.text, lang: p.lang, en: p.en, mine: true, date: e.date, x: at.x, y: at.y, look: { ...p.look, extra: 0, seed: e.seed } }), false);
    scene.shed(p, 5); nextAt = Math.max(nextAt, performance.now() + 7000);
    const h = scene.head(p), r = painting.getBoundingClientRect(), t = $('tab-mine').getBoundingClientRect();
    ritual.carry({ x: h.x + r.left, y: h.y + r.top + 14 }, { x: t.left + t.width / 2, y: t.top + t.height / 2 }, accentOf(p.look.species, p.look.hue)).then(() => { $('tab-mine').classList.add('got'); setTimeout(() => $('tab-mine').classList.remove('got'), 1800); });
  }
  if (!kept) notice('Planted for now, but this browser is not letting us save it');
  else { $('said').textContent = ''; setTimeout(() => ($('said').textContent = 'Growing in your garden too'), 60); }
}
words.onMeToo = meToo;
let noticeT = 0;
function hush() { $('notice').classList.remove('on'); }
function notice(text: string, acts: [string, () => void][] = [], ms = 9000) {
  const n = $('notice'); n.replaceChildren(el('span', '', text)); for (const [l, f] of acts) { const b = el('button', '', l); b.type = 'button'; b.onclick = () => { hush(); f(); }; n.append(b); }
  n.classList.add('on'); clearTimeout(noticeT);
  const later = () => { noticeT = window.setTimeout(() => (n.contains(document.activeElement) || n.matches(':hover') ? later() : hush()), ms); }; later();
}

// ---------- write ----------
const dW = $<HTMLDialogElement>('d-write'), T = $<HTMLTextAreaElement>('w-text'), Lsel = $<HTMLSelectElement>('w-lang');
let editing: Entry | null = null, writeLang = flag.get('lang') || defaultLang();
for (const l of LANGS) { const o = el('option', '', l.own); o.value = l.code; if (l.code !== 'und') o.lang = l.code; Lsel.append(o); }
const dress = () => {
  const code = detect(T.value, Lsel.value); T.lang = code === 'und' ? '' : code; T.dir = T.value.trim() ? (isRtl(T.value) ? 'rtl' : 'ltr') : ['ar', 'ur'].includes(Lsel.value) ? 'rtl' : 'ltr';
  if (code !== Lsel.value && T.value.trim() && !LANGS.some((l) => l.opening.trim() === T.value.trim())) Lsel.value = code;
  const left = 280 - [...T.value].length; $('w-count').textContent = left <= 60 ? `${left} left` : '';
  if (!CSS.supports('field-sizing', 'content')) { T.style.height = 'auto'; T.style.height = T.scrollHeight + 'px'; }
};
const invite = () => { const l = langOf(writeLang), o = $('write-open'); o.textContent = (l.opening || 'Alhamdulillah').trim().replace(/[,،]$/, '') + ' …'; o.lang = l.code === 'und' ? 'en' : l.code; o.dir = isRtl(o.textContent) ? 'rtl' : 'ltr'; };
invite();
Lsel.onchange = () => { const bare = !T.value.trim() || LANGS.some((l) => l.opening.trim() === T.value.trim()); writeLang = Lsel.value; flag.set('lang', writeLang); if (bare) T.value = langOf(writeLang).opening; T.placeholder = ''; invite(); dress(); T.focus(); T.setSelectionRange(T.value.length, T.value.length); };
T.oninput = () => { T.value = T.value.replace(/\n+/g, ' '); $('w-err').textContent = ''; T.removeAttribute('aria-invalid'); dress(); };
T.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $<HTMLFormElement>('w-form').requestSubmit(); } };
const who = () => (document.querySelector('input[name=who]:checked') as HTMLInputElement).value;
const whoNote = () => { $('w-note').textContent = who() === 'shared' ? 'In the real app, someone checks each shared line before it appears. For now, nothing leaves this device.' : 'It stays on this device, in your garden, where only you can read it.'; };
document.querySelectorAll('input[name=who]').forEach((i) => ((i as HTMLInputElement).onchange = whoNote));
function openWrite(edit: Entry | null = null) {
  if (busy) return; editing = edit; hush(); T.value = edit ? edit.text : langOf(writeLang).opening; Lsel.value = edit ? edit.lang : writeLang;
  $('w-title').textContent = edit ? 'Say it in your own words' : 'What are you grateful to Allah for?'; $('w-go').textContent = edit ? 'Keep these words' : 'Plant it';
  dW.querySelector('fieldset')!.hidden = !!edit; $('w-err').textContent = ''; (document.querySelector('input[name=who][value=private]') as HTMLInputElement).checked = true; whoNote();
  if (edit) $('w-note').textContent = 'This changes the line in your garden. The one that reminded you stays as it is.';
  dW.showModal(); dress(); T.focus(); if (edit) T.select(); else T.setSelectionRange(T.value.length, T.value.length);
}
$('write').onclick = () => openWrite();
$<HTMLFormElement>('w-form').onsubmit = (ev) => {
  ev.preventDefault(); const text = T.value.trim().replace(/\s+/g, ' ');
  if (!text || LANGS.some((l) => l.opening.trim() === text)) { $('w-err').textContent = 'Write a few words first'; T.setAttribute('aria-invalid', 'true'); T.focus(); return; }
  const lang = detect(text, Lsel.value);
  if (editing) { const id = editing.id; save(load().map((e) => (e.id === id ? { ...e, text, lang, en: text === e.text ? e.en : undefined } : e))); for (const p of shared.plants) if (p.id === 'k' + id) { p.text = text; p.lang = lang; p.en = undefined; } dW.close(); if (view === 'mine') { const p = mine.plants.find((o) => o.id === id); if (p) { p.text = text; p.lang = lang; } } notice('Your words are in your garden', view === 'shared' ? [['See my garden', () => show('mine')]] : []); return; }
  plantLine(text, lang, who() === 'shared');
};
async function plantLine(text: string, lang: string, share: boolean) {
  busy = true; writeLang = Lsel.value; flag.set('lang', writeLang); invite();
  const R = rng(hash(text) ^ (Date.now() & 0xffff)), sp = R() < 0.16 ? (['almond', 'pomegranate', 'cypress'] as Species[])[Math.floor(R() * 3)] : HERBS_ONLY[Math.floor(R() * HERBS_ONLY.length)];
  const e: Entry = { id: newId(), text, lang, date: Date.now(), shared: share, fromOther: false, species: sp, hue: Math.floor(R() * colourCount(sp)), seed: Math.floor(R() * 2 ** 31) };
  // Mirror the textarea so each letter can be measured in place.
  const cs = getComputedStyle(T), r = T.getBoundingClientRect(), m = el('div', '', text);
  Object.assign(m.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', font: cs.font, lineHeight: cs.lineHeight, padding: cs.padding, direction: cs.direction, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: cs.color, zIndex: '9', visibility: 'hidden' });
  document.body.append(m); const glyphs = lift(m); m.remove();
  const kept = save([...load(), e]); dW.close(); words.clear(); if (!entered) enter(true);
  const goal = share ? 'shared' : 'mine';
  let p: Plant, near: Plant | null = null;
  const travel = async () => { if (view !== goal) { await show(goal); } };
  // Letters begin to lift at once, while the right garden comes into view behind them.
  if (view !== goal) await travel(); else if (goal === 'mine') { /* already here */ }
  if (share) { const c = scene.toWorld(scene.w / 2, scene.h * 0.62), at = scene.spotNear(c.x, c.y, 0, 100); p = { ...plantOf(e), ...at }; }
  else { mine.plants = mine.plants.filter((o) => o.id !== e.id); mine.vines = mine.vines.filter((v) => v.to !== e.id && v.from !== e.id); const a = addMine(e, true); p = a.p; near = a.near; }
  $('empty').hidden = true;
  const W = scene.world, back = { ...W.cam }, close = scene.w < 700 ? 1.85 : 1.6;
  scene.glide(p.x, p.y - 34, close, 2900); await ritual.plant(glyphs, p);
  if (scene.reduced) await wait(100); else await wait(380);
  scene.sprout(p, 0, 5200); scene.addVine(p.id, rootVine(p.x, p.y, p.look.seed), 3600, 300);
  if (near && Math.hypot(near.x - p.x, near.y - p.y) < 190) scene.link(near, p, true, 3000);
  await wait(scene.reduced ? 200 : 4500); scene.shed(p, 9); scene.impulse(p.x, p.y, 0.3);
  tell(p, { pinned: true, note: share ? 'Only you see this for now' : undefined }); captions();
  notice(!kept ? 'Planted for now, but this browser is not letting us save it' : share ? 'Planted. In the real app it would be checked before others see it' : 'Planted in your garden', view === 'shared' ? [['See my garden', () => show('mine')]] : []);
  busy = false; nextAt = performance.now() + 11000; $('write').focus({ preventScroll: true });
  await wait(3800); if (!busy && scene.world === W && !scene.gliding) scene.glide(p.x * 0.7 + back.x * 0.3, p.y - (p.text.length > 140 ? 150 : 60), 1, 2400);
}

// ---------- controls ----------
$('walk').onclick = () => {
  if (busy) return; if (!entered) return enter(); hush(); words.clear();
  if (view === 'mine') { const pool = mine.plants.filter((p) => p.id !== lastRemind), p = pool[Math.floor(Math.random() * pool.length)] ?? mine.plants[0]; if (!p) return; lastRemind = p.id; scene.glide(p.x, p.y - 70, 1.25, 1700).then(() => { if (view === 'mine') tell(p, { pinned: true, note: p.fromOther ? 'Someone else’s line reminded you' : undefined }); }); return; }
  const c = scene.world.cam, spots = [[-420, -330], [420, -330], [-420, 350], [420, 350], [0, 60], [-430, 30], [430, 30], [0, 380], [0, -360]].map(([x, y]) => scene.clampCam({ x, y, z: 1 })).filter((s) => Math.hypot(s.x - c.x, s.y - c.y) > 170 && !trail.includes(`${s.x | 0},${s.y | 0}`));
  const s = spots.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[Math.floor(Math.random() * Math.min(3, spots.length))] ?? { x: 0, y: 60 }; trail.push(`${s.x | 0},${s.y | 0}`); if (trail.length > 3) trail.shift();
  scene.glide(s.x, s.y, 1, 2600).then(() => { nextAt = performance.now() + 500; if (scene.paused && view === 'shared') { const p = shared.plants.find((o) => words.roomFor(o)); if (p) words.open(p); } });
};
let lastRemind = ''; const trail: string[] = [];
$('pause').onclick = () => { scene.paused = !scene.paused; $('pause').textContent = scene.paused ? 'Play' : 'Pause'; nextAt = performance.now() + 600; };
const openDialog = (id: string) => $<HTMLDialogElement>(id).showModal();
$('light').onclick = () => openDialog('d-light'); $('about').onclick = () => openDialog('d-about'); $('list').onclick = () => { fillList(); openDialog('d-list'); };
document.querySelectorAll('dialog').forEach((d) => { d.addEventListener('click', (e) => { const r = d.getBoundingClientRect(), m = e as MouseEvent; if (e.target === d && m.detail && (m.clientX < r.left || m.clientX > r.right || m.clientY < r.top || m.clientY > r.bottom)) d.close(); }); d.querySelectorAll('[data-close]').forEach((b) => ((b as HTMLElement).onclick = () => d.close())); d.addEventListener('close', () => (nextAt = performance.now() + 1800)); });
function fillList() {
  const items = view === 'mine' ? [...load()].reverse().map((e) => ({ e, p: plantOf(e) })) : shared.plants.filter((p) => scene.inView(p) && p.g >= 1).map((p) => ({ e: null, p }));
  $('l-title').textContent = view === 'mine' ? 'My garden' : 'Growing in this part'; $('l-note').textContent = view === 'mine' ? 'Newest first. Kept in this browser.' : 'Samples for this prototype. Close this and choose Walk on to see another part.';
  $('l-items').replaceChildren(...items.map(({ e, p }) => {
    const li = el('li'), s = said(p, () => {}), acts = el('div', 'acts'); li.append(s.orig); if (s.tr) li.append(s.tr);
    if (!p.mine) { const b = el('button', 'metoo', hasMine(p) ? 'In your garden' : 'Me too'); b.type = 'button'; b.disabled = hasMine(p); b.onclick = () => { meToo(p); b.textContent = 'In your garden'; b.setAttribute('aria-disabled', 'true'); b.onclick = null; }; acts.append(b); }
    if (s.toggle) acts.append(s.toggle);
    if (e) {
      acts.prepend(el('span', 'cap', new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(e.date) + (e.shared ? ', shared' : ''))); 
      const ed = el('button', 'quiet', 'Edit'); ed.type = 'button'; ed.onclick = () => { $<HTMLDialogElement>('d-list').close(); openWrite(load().find((o) => o.id === e.id)!); }; acts.append(ed);
      const rm = el('button', 'quiet', 'Remove'); rm.type = 'button'; rm.onclick = () => { if (rm.dataset.sure) { save(load().filter((o) => o.id !== e.id)); shared.plants = shared.plants.filter((o) => o.id !== e.id && o.id !== 'k' + e.id); shared.vines = shared.vines.filter((v) => v.to !== 'k' + e.id && v.to !== e.id); words.clear(); buildMine(); captions(); const nx = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('button') as HTMLElement | null; li.remove(); if (nx) nx.focus(); else $<HTMLDialogElement>('d-list').close(); } else { rm.dataset.sure = '1'; rm.textContent = 'Remove for good?'; } }; rm.onblur = () => { delete rm.dataset.sure; rm.textContent = 'Remove'; }; acts.append(rm);
    }
    li.append(acts); return li;
  }));
}

// ---------- walking about ----------
let drag: { x: number; y: number; moved: number; id: number } | null = null, lastX = 0;
painting.addEventListener('pointerdown', (e) => { if (busy || (e.target as HTMLElement).closest('.word-in, .page') || e.button) return; drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }; });
painting.addEventListener('pointermove', (e) => {
  const r = painting.getBoundingClientRect();
  if (drag && drag.id === e.pointerId) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); if (drag.moved > 6 && entered) { if (!painting.hasPointerCapture(e.pointerId)) painting.setPointerCapture(e.pointerId); scene.pan(dx, dy); if (!scene.reduced) for (const p of scene.world.plants) p.vel -= Math.max(-24, Math.min(24, dx)) * 0.0011; } drag.x = e.clientX; drag.y = e.clientY; return; }
  if (e.pointerType === 'mouse') { const w = scene.toWorld(e.clientX - r.left, e.clientY - r.top); scene.breeze(w.x, w.y, e.clientX - lastX); lastX = e.clientX; painting.classList.toggle('over', entered && !!scene.hit(e.clientX - r.left, e.clientY - r.top)); }
});
const up = (e: PointerEvent) => { if (drag && drag.moved <= 6 && e.type === 'pointerup' && entered) { const r = painting.getBoundingClientRect(), p = scene.hit(e.clientX - r.left, e.clientY - r.top); if (p) { tell(p, { pinned: true }); scene.impulse(p.x - 1, p.y, 0.25); nextAt = Math.max(nextAt, performance.now() + 5000); } } drag = null; };
painting.addEventListener('pointerup', up); painting.addEventListener('pointercancel', up);
painting.addEventListener('wheel', (e) => { if (!entered || busy) return; e.preventDefault(); scene.pan(-e.deltaX, -e.deltaY); }, { passive: false });
painting.addEventListener('keydown', (e) => {
  if (e.target !== painting || busy) return; const k = ({ ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] } as Record<string, number[]>)[e.key];
  if (k && entered) { e.preventDefault(); const c = scene.world.cam, z = scene.zoom(); scene.glide(c.x - k[0] / z, c.y - k[1] / z, c.z, 320); }
  if (e.key === 'Enter' && entered) { e.preventDefault(); const c = scene.toWorld(scene.w / 2, scene.h * 0.6), p = scene.world.plants.filter((o) => scene.inView(o, 20) && !words.list.some((w) => w.plant === o) && !keyed.includes(o.id)).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; if (!p) { keyed.length = 0; return; } keyed.push(p.id); const w = tell(p, { pinned: true }); (w.root.querySelector('button') as HTMLElement | null)?.focus(); }
  if (e.key === 'Escape') words.clear();
});
const keyed: string[] = [];
$('words').addEventListener('keydown', (e) => { if (e.key === 'Escape') { words.clear(); painting.focus(); } });

// Keep the writing sheet above on-screen keyboards that overlay the page.
const vv = window.visualViewport; if (vv) { const f = () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }

// ---------- start ----------
buildShared(); captions();
$('opening').hidden = false;
if (q.has('garden')) { entered = true; $('opening').hidden = true; view = 'shared'; show('mine'); }
else { shared.cam = scene.clampCam({ x: 0, y: 40, z: 1 }); clearingFromPage(); document.fonts.ready.then(clearingFromPage); addEventListener('resize', () => requestAnimationFrame(clearingFromPage)); scene.riseAll({ x: 0, y: 0 }, 2.1); }
if (import.meta.env.DEV) Object.assign(window, { mz: { scene, words, shared, mine, show, get nextAt() { return nextAt; } } });
