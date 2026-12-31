import * as THREE from 'three';
import { clamp, lerp } from '../util';
import { KINDS, flowerGeometry, flowerMaterial } from './flowers';
import { backdropStars, dirOf, dome, dust, grain } from './heavens';
import { ground, grass, wild } from './meadow';
import { heartPoints, setInst, setPts, starMesh, threadMesh } from './stars';
import { hill, streamX } from './field';
import type { Spot } from './layout';

export interface Node {
  id: string; text: string; lang: string; en?: string; at: Spot; kind: number; hue: number; seed: number;
  chain?: number; step?: number; parent?: string; mine?: boolean; shared?: boolean; date?: number; fromOther?: boolean;
  /** line: a real one from the shared garden. tr: its translation, once asked for. */
  line?: boolean; tr?: string;
  g: number; delay: number; rate: number; gone?: boolean;
  /** glow: being looked at now. gain: how many it has reminded, eased towards `gave`. */
  glow: number; gain: number; gave: number;
}
export type Look = 'garden' | 'sky';
/** a: how visible the thread is now. Threads show themselves briefly and then rest. */
export interface Thread { from: Node; to: Node; g: number; rate: number; a?: number; hold?: number }
type View = { x: number; z: number; d: number; az: number; el: number; fov: number };

const D = Math.PI / 180, FOV = 56, MAXFOV = 82, MINFOV = 24, MIND = 4.6;
const col = (h: string) => new THREE.Color().setStyle(h, '');
/** Flower, its depth, and the colour of its star. A small family of dusk colours. */
export const HUES = [['#f4ecdc', '#cdb98a', '#fff1d6'], ['#e58f78', '#9a3f3c', '#ffc9a6'], ['#eebdb4', '#b9737c', '#ffd8cc'], ['#f0cf94', '#c98a4c', '#ffdca4'], ['#a9c0dc', '#5a72a6', '#c6deff'], ['#f2f0ea', '#a3b394', '#eefaf4'], ['#f4e4d0', '#d08f74', '#ffe6cc']].map((r) => r.map(col));
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), fr = (x: number) => x - Math.floor(x);

export class World {
  nodes: Node[] = []; threads: Thread[] = []; look: Look = 'garden'; tilt = 0; reduced = false; w = 1; h = 1;
  view: View = { x: 0, z: 4, d: 15, az: 0, el: 40 * D, fov: MAXFOV };
  shift = 0; shiftTo = 0; frames: ((now: number, dt: number) => void)[] = []; fps = 60; level = 0;
  private r: THREE.WebGLRenderer; private cam = new THREE.PerspectiveCamera(FOV, 1, 0.12, 1000); private sceneG = new THREE.Scene();
  private u: Record<string, THREE.IUniform>; private flowers: THREE.Mesh[]; private stars: THREE.Mesh; private hearts: THREE.Points; private tG: THREE.Mesh; private tS: THREE.Mesh; private grasses: THREE.Mesh[]; private full: number[]; private land: THREE.Mesh; private wild: THREE.Points;
  private dirty = true; private byId = new Map<string, Node>(); private wide = 1; private fly: { from: View; to: View; t0: number; ms: number; out: number; done: (ok: boolean) => void } | null = null;
  private turn: { a: number; b: number; t0: number; ms: number } | null = null; private vel = { x: 0, y: 0 }; private last = 0; private lastT = 0; private slow: number[] = []; private skipped = false; private busyUntil = 0; private settled = 0;
  opening = 1; private openTo = 1;
  /** Fixed quality, for reviewing: ?quality=0 (full) to 4 (lightest). */
  private fixed = new URLSearchParams(location.search).get("quality");

  constructor(private cv: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: (devicePixelRatio || 1) < 2, powerPreference: 'high-performance', alpha: false }); this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    const V2 = THREE.Vector2, V3 = THREE.Vector3; this.u = { uTime: { value: 0 }, uEye: { value: new V3() }, uAt: { value: new V3() }, uFade: { value: 1 }, uSmall: { value: 1 }, uPx: { value: 1 }, uZoom: { value: 0 }, uSky: { value: 0 }, uOpen: { value: 1 }, uDim: { value: 1 }, uSel: { value: new THREE.Vector4(0, 0, 0, 0) }, uRes: { value: new V2(1, 1) }, uDust: { value: dust() }, uGrain: { value: grain() } };
    const u = this.u; this.grasses = [grass(u, 24000, 19, { h: 0.46, w: 0.014 }), grass(u, 14000, 64, { h: 0.5, w: 0.042 })]; this.full = [24000, 14000]; this.land = ground(u); this.wild = wild(u, 1500, 60);
    this.flowers = KINDS.map((k) => { const m = new THREE.Mesh(flowerGeometry(k), flowerMaterial(u)); m.frustumCulled = false; return m; });
    this.stars = starMesh(u); this.hearts = heartPoints(u); this.tG = threadMesh(u); this.tS = threadMesh(u); (this.tS.material as THREE.ShaderMaterial).uniforms.uMode.value = 1; (this.tS.material as THREE.ShaderMaterial).depthTest = false;
    this.sceneG.add(dome(u), backdropStars(u, 900), this.land, ...this.grasses, this.wild, ...this.flowers, this.tG, this.hearts, this.tS, this.stars);
    const gl = this.r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.level = /swiftshader|llvmpipe|software|basic render/i.test(name) ? 4 : 0; if (this.fixed) this.level = clamp(Number(this.fixed), 0, 4); this.resize(); new ResizeObserver(() => this.resize()).observe(cv);
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); cv.addEventListener('webglcontextrestored', () => (this.dirty = true));
    document.addEventListener('visibilitychange', () => { this.last = 0; this.slow = []; }); requestAnimationFrame((n) => this.tick(n));
  }
  /** Lighter steps for slower devices: fewer pixels first, then less grass. */
  private resize() {
    this.w = this.cv.clientWidth || innerWidth; this.h = this.cv.clientHeight || innerHeight; const dpr = Math.min([2, 1.6, 1.3, 1.1, 0.7][this.level], devicePixelRatio || 1), keep = [1, 0.85, 0.6, 0.4, 0.12][this.level];
    this.r.setPixelRatio(dpr); this.r.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h; this.u.uPx.value = dpr; (this.u.uRes.value as THREE.Vector2).set(this.w * dpr, this.h * dpr);
    this.grasses.forEach((g, i) => ((g.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(this.full[i] * keep))); this.wide = clamp(this.w / this.h / 0.462, 0.9, 2.6); this.dirty = true; this.view = this.bound(this.view);
  }
  // ---- places ----
  private get hw() { return 9.5 * Math.pow(this.wide, 0.72); }
  private get hs() { return 22 * D * Math.pow(this.wide, 0.8); }
  ground(n: { at: Spot }) { const z = 13 - n.at.v * 38; let x = n.at.u * this.hw; const s = streamX(z), k = x - s; if (Math.abs(k) < 1.9) x = s + (k < 0 ? -1.9 : 1.9) + k * 0.12; return { x, z, y: hill(x, z) }; }
  heaven(n: { at: Spot }) { const el = (18 + n.at.v * 57) * D; return { el, az: (n.at.u * this.hs) / Math.max(0.36, Math.cos(el)) }; }
  private tall(n: Node) { return 0.68 + fr(n.seed * 0.00037) * 0.34; }
  private lean(n: Node): [number, number] { return [(fr(n.seed * 0.00071) - 0.5) * 0.3, (fr(n.seed * 0.00113) - 0.5) * 0.2]; }
  headOf(n: Node) { const p = this.ground(n), h = this.tall(n) * clamp(n.g / 0.55), l = this.lean(n); return new THREE.Vector3(p.x + l[0] * h, p.y + h + 0.05, p.z + l[1] * h); }
  /** Where an entry is on the screen now. */
  screen(n: Node) {
    const v = this.tilt < 0.5 ? this.headOf(n) : (() => { const s = this.heaven(n); return dirOf(s.az, s.el, 300).add(this.cam.position); })(); v.project(this.cam);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h, front: v.z < 1 };
  }
  pick(x: number, y: number, reach = 40): Node | null { let best: Node | null = null, bd = reach; for (const n of this.nodes) { if (n.gone || n.g < 0.4) continue; const s = this.screen(n); if (!s.front) continue; const near = this.look === 'garden' ? 1 : 1.0, d = Math.hypot(s.x - x, s.y - y) * near; if (d < bd) { bd = d; best = n; } } return best; }
  get(id?: string) { return id ? this.byId.get(id) : undefined; }
  // ---- contents ----
  add(n: Node, from?: Node, grown = true) { if (from) from.gave++; this.nodes.push(n); this.byId.set(n.id, n); if (from) this.threads.push({ from, to: n, g: grown ? 1 : 0, rate: 1 / 5 }); this.dirty = true; return n; }
  remove(n: Node) { this.nodes = this.nodes.filter((o) => o !== n); this.threads = this.threads.filter((t) => t.from !== n && t.to !== n); this.byId.delete(n.id); this.dirty = true; }
  load(nodes: Node[], threads: Thread[]) { this.clear(); this.nodes = nodes; this.threads = threads; for (const n of nodes) this.byId.set(n.id, n); }
  clear() { this.nodes = []; this.threads = []; this.byId.clear(); this.dirty = true; }
  touch() { this.dirty = true; }
  // ---- views ----
  whole(): Partial<View> { const t = Math.tan((FOV / 2) * D), a = this.w / this.h; return this.look === 'garden' ? { x: 0, z: -3, d: clamp(Math.max((this.hw * 0.98) / (t * a), 27), 24, 50) * this.scope } : { az: 0, el: 40 * D, fov: Math.max(40, MAXFOV * Math.pow(this.scope, 0.75)) }; }
  /** How much of the plan is in use: a small garden is seen from nearer. */
  scope = 1; paused = false;
  isWhole() { const v = this.view, w = this.whole(); return this.look === 'garden' ? v.d > w.d! * 0.86 : v.fov > w.fov! * 0.89; }
  to(n: Node, close = 1): Partial<View> { const g = this.ground(n), s = this.heaven(n); return this.look === 'garden' ? { x: g.x, z: g.z, d: lerp(11, 7.4, close) } : { az: s.az, el: s.el, fov: lerp(60, 48, close) }; }
  private maxD() { return Math.max(30, (this.look === 'garden' ? this.whole().d! : 40) * 1.15); }
  private bound(v: View): View { return { x: clamp(v.x, -this.hw, this.hw), z: clamp(v.z, -25, 13), d: clamp(v.d, MIND, this.maxD()), fov: clamp(v.fov, MINFOV, MAXFOV), el: clamp(v.el, (6 + (v.fov - 30) * 0.63) * D, (84 - v.fov * 0.12) * D), az: clamp(v.az, -this.reachAz(v), this.reachAz(v)) }; }
  private reachAz(v: View) { return (this.hs + 3 * D) / Math.max(0.36, Math.cos(v.el)); }
  go(to: Partial<View>, ms = 1600): Promise<boolean> {
    this.stop(); const from = { ...this.view }, end = this.bound({ ...this.view, ...to });
    if (this.reduced) { this.view = end; this.fade(); return Promise.resolve(true); }
    const dist = this.look === 'garden' ? Math.hypot(end.x - from.x, end.z - from.z) / 14 : Math.hypot((end.az - from.az) * Math.cos(end.el), end.el - from.el) / (28 * D);
    return new Promise((done) => (this.fly = { from, to: end, t0: performance.now(), ms, out: Math.min(0.2, dist * 0.1), done }));
  }
  /** Real cost of one picture on the graphics chip, in milliseconds. For measuring only. */
  cost(n = 24) { const g = this.r.getContext(), b = new Uint8Array(4); this.place(); this.r.render(this.sceneG, this.cam); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); const t = performance.now(); for (let i = 0; i < n; i++) this.r.render(this.sceneG, this.cam); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); return (performance.now() - t) / n; }
  private fade() { this.cv.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); }
  stop() { const f = this.fly; this.fly = null; this.vel.x = this.vel.y = 0; f?.done(false); }
  get flying() { return !!this.fly; }
  /** Look up at the sky, or back down to the garden, keeping hold of the same entry. */
  turnTo(look: Look, keep?: Node | null) {
    if (look === this.look) return; this.stop(); this.look = look; const v = keep ? this.to(keep, 0.8) : this.whole(); if (!keep && look === 'garden') v.d = 15, v.z = 3; this.view = this.bound({ ...this.view, ...v });
    if (this.reduced) { this.tilt = look === 'sky' ? 1 : 0; this.fade(); } else this.turn = { a: this.tilt, b: look === 'sky' ? 1 : 0, t0: performance.now(), ms: 4200 };
  }
  enter() { this.openTo = 0; if (this.reduced) this.opening = 0; }
  // ---- hands ----
  drag(dx: number, dy: number) {
    const v = this.view; if (this.look === 'garden') { const k = (2 * v.d * Math.tan((FOV / 2) * D)) / this.h; v.x -= dx * k; v.z -= (dy * k) / Math.max(0.42, Math.sin(this.pitch(v.d))); }
    else { const k = (v.fov * D) / this.h; v.az -= (dx * k) / Math.max(0.36, Math.cos(v.el)); v.el += dy * k; }
    this.soft(); this.busyUntil = performance.now() + 900;
  }
  /** Past the edge the world resists, then eases back, so nobody can get lost. */
  private soft() { const v = this.view, b = this.bound(v), k = 0.12; for (const a of ['x', 'z', 'az', 'el'] as const) v[a] = b[a] + (v[a] - b[a]) * (1 - k); }
  zoom(f: number, x: number, y: number) {
    const v = this.view, px = x - this.w / 2, py = y - (this.h / 2 - this.shift); const before = this.look === 'garden' ? v.d : v.fov; if (this.look === 'garden') v.d = clamp(v.d / f, MIND, this.maxD()); else v.fov = clamp(v.fov / f, MINFOV, MAXFOV);
    const r = (this.look === 'garden' ? v.d : v.fov) / before, m = 1 - r; if (this.look === 'garden') { const k = (2 * before * Math.tan((FOV / 2) * D)) / this.h; v.x += px * k * m; v.z += clamp((py * k * m) / Math.max(0.42, Math.sin(this.pitch(before))), -2.5, 2.5); } else { const k = (before * D) / this.h; v.az += (px * k * m) / Math.max(0.36, Math.cos(v.el)); v.el -= py * k * m; }
    this.view = this.bound(v); this.busyUntil = performance.now() + 900;
  }
  fling(vx: number, vy: number) { if (this.reduced) return; const m = Math.hypot(vx, vy), k = m > 2600 ? 2600 / m : 1; if (m > 60) { this.vel.x = vx * k; this.vel.y = vy * k; } }
  get still() { return !this.fly && !this.turn && Math.hypot(this.vel.x, this.vel.y) < 8; }
  // ---- frame ----
  private pitch(d: number) { const t = clamp(Math.log(d / 5.5) / Math.log(44 / 5.5)); return lerp(7.5, 23, t * t * (3 - 2 * t)) * D; }
  private tick(now: number) {
    requestAnimationFrame((n) => this.tick(n)); if (document.hidden) return; const raw = this.last ? now - this.last : 16; this.last = now; const dt = Math.min(0.05, raw / 1000);
    this.pace(raw); this.move(now, dt); for (const f of this.frames) f(now, dt); this.grow(dt);
    const calm = this.still && now > this.busyUntil && this.opening === this.openTo && Math.abs(this.shift - this.shiftTo) < 0.3; this.settled = calm ? this.settled + dt : 0;
    // Nothing but the wind is moving: half the frames are enough, and kinder to the battery.
    if (this.settled > 1 && !this.skipped && !this.dirty) { this.skipped = true; return; } this.skipped = false; if (!this.reduced && !this.paused) this.u.uTime.value += this.lastT ? Math.min(0.1, (now - this.lastT) / 1000) * 0.6 : 0; this.lastT = now; this.place(); if (this.dirty) this.fill(); this.r.render(this.sceneG, this.cam);
  }
  private pace(ms: number) {
    if (ms > 400 || this.fixed) return; this.slow.push(ms); if (this.slow.length < 45) return; const s = [...this.slow].sort((a, b) => a - b)[Math.floor(this.slow.length * 0.6)]; this.slow = []; this.fps = 1000 / s; if (s > 24 && this.level < 4) { this.level += s > 45 ? 2 : 1; this.level = Math.min(4, this.level); this.resize(); }
  }
  private move(now: number, dt: number) {
    const v = this.view, f = this.fly;
    if (f) { const t = clamp((now - f.t0) / f.ms), e = ease(t), up = 1 + Math.sin(Math.PI * e) * f.out, lg = (a: number, b: number) => Math.exp(lerp(Math.log(a), Math.log(b), e)); v.x = lerp(f.from.x, f.to.x, e); v.z = lerp(f.from.z, f.to.z, e); v.az = lerp(f.from.az, f.to.az, e); v.el = lerp(f.from.el, f.to.el, e); v.d = this.look === 'garden' ? lg(f.from.d, f.to.d) * up : lg(f.from.d, f.to.d); v.fov = this.look === 'sky' ? Math.min(MAXFOV, lg(f.from.fov, f.to.fov) * up) : v.fov; if (t >= 1) { this.fly = null; f.done(true); } }
    else if (Math.hypot(this.vel.x, this.vel.y) > 6) { this.drag(this.vel.x * dt, this.vel.y * dt); const k = Math.exp(-3.4 * dt); this.vel.x *= k; this.vel.y *= k; }
    else if (!this.held) { const b = this.bound(v), k = 1 - Math.exp(-7 * dt); for (const a of ['x', 'z', 'az', 'el'] as const) v[a] += (b[a] - v[a]) * k; }
    if (this.turn) { const t = clamp((now - this.turn.t0) / this.turn.ms); this.tilt = lerp(this.turn.a, this.turn.b, ease(t)); if (t >= 1) this.turn = null; }
    this.shift = this.reduced ? this.shiftTo : lerp(this.shift, this.shiftTo, 1 - Math.exp(-1.6 * dt)); this.opening += Math.sign(this.openTo - this.opening) * Math.min(Math.abs(this.openTo - this.opening), dt / 2.6);
  }
  held = false;
  private place() {
    const v = this.view, p = this.pitch(v.d), c = this.cam, o = ease(this.opening), s = this.tilt, ty = hill(v.x, v.z) + 0.72; c.position.set(v.x, ty + Math.sin(p) * v.d, v.z + Math.cos(p) * v.d); c.position.y = Math.max(c.position.y, hill(c.position.x, c.position.z) + 1.05);
    const down = -Math.atan2(c.position.y - ty, Math.cos(p) * v.d), yaw = lerp(0, v.az, s); let pitch = lerp(down, v.el, s), fov = lerp(FOV, v.fov, s); pitch = lerp(pitch, 15 * D, o); fov = lerp(fov, 62, o);
    c.rotation.set(pitch, -yaw, 0, 'YXZ'); c.fov = fov; if (Math.abs(this.shift) > 0.5) c.setViewOffset(this.w, this.h, 0, this.shift, this.w, this.h); else { if (c.view?.enabled) c.clearViewOffset(); c.updateProjectionMatrix(); } c.updateMatrixWorld();
    const u = this.u; (u.uEye.value as THREE.Vector3).copy(c.position); (u.uAt.value as THREE.Vector3).set(v.x, 0, lerp(v.z, c.position.z - 9, 0.35)); u.uOpen.value = o; u.uDim.value += ((this.lit ? 0.42 : 1 - 0.55 * o) - u.uDim.value) * 0.03; const sel = this.get(this.lit ?? '') , S4 = u.uSel.value as THREE.Vector4; if (sel) { const q = this.headOf(sel); S4.set(q.x, q.y, q.z, sel.glow); } else S4.w *= 0.9; u.uSky.value = Math.max(clamp((s - 0.15) / 0.7), 0.3 + o * 0.4); u.uZoom.value = clamp((70 - v.fov) / (70 - 28)) * s;
    // The far whole view needs slightly fuller flowers; when looking up, the meadow is not drawn at all.
    u.uSmall.value = 1 + clamp((v.d - 9) / 30) * 0.35; const low = s < 0.97; for (const m of [...this.flowers, this.hearts, this.tG]) m.visible = low; this.grasses[0].visible = low && v.d < 22; this.grasses[1].visible = this.wild.visible = low;
  }
  private grow(dt: number) {
    for (const n of this.nodes) {
      if (n.delay > 0) { n.delay -= dt; continue; } const want = n.gone ? 0 : 1; if (n.g !== want) { n.g = this.reduced ? want : clamp(n.g + Math.sign(want - n.g) * dt * n.rate); this.dirty = true; if (n.gone && n.g <= 0) { this.remove(n); continue; } }
      const l = n.id === this.lit ? 1 : 0, d = l - n.glow; if (Math.abs(d) > 0.004) { n.glow += d * (this.reduced ? 1 : 1 - Math.exp(-1.3 * dt)); this.dirty = true; } else n.glow = l;
      if (n.gain !== n.gave) { n.gain = this.reduced ? n.gave : n.gain < n.gave ? Math.min(n.gave, n.gain + dt / 2.6) : n.gave; this.dirty = true; }
    }
    for (const t of this.threads) {
      if (t.g < 1) { t.g = this.reduced ? 1 : Math.min(1, t.g + dt * t.rate); t.hold = 2.5; this.dirty = true; }
      // A thread is only for the line being read, and only for a few breaths.
      const mine = this.lit !== null && (t.from.id === this.lit || t.to.id === this.lit); if (mine && this.litAge < 7) t.hold = 0.1; else if (t.hold) t.hold = Math.max(0, t.hold - dt);
      const want = t.hold ? 1 : 0, a = t.a ?? 0; if (Math.abs(want - a) > 0.004) { t.a = a + clamp(want - a, -dt / 2.4, dt / 1.8); this.dirty = true; } else t.a = want;
    }
    this.litAge = this.lit === this.litWas ? this.litAge + dt : 0; this.litWas = this.lit;
  }
  lit: string | null = null; private litAge = 0; private litWas: string | null = null;
  /** With many lines, only a few stand out. The rest are the faintest dust, so more never means busier. */
  private present(n: Node) { return n.id === this.lit || n.glow > 0.02 || n.g < 1 || fr(n.seed * 0.000417) < (this.w < 700 ? 24 : 36) / Math.max(1, this.nodes.length); }
  private fill() {
    this.dirty = false; const by: { P: number[]; A: number[]; B: number[]; C: number[]; E: number[] }[] = KINDS.map(() => ({ P: [], A: [], B: [], C: [], E: [] })), hp: number[] = [], ha: number[] = [], hb: number[] = [], S = { d: [] as number[], c: [] as number[], a: [] as number[], l: [] as number[] };
    for (const n of this.nodes) {
      const here = this.present(n);
      const p = this.ground(n), k = by[n.kind % KINDS.length], h = HUES[n.hue % HUES.length], T = this.tall(n), l = this.lean(n), s1 = fr(n.seed * 0.000317), size = (0.68 + fr(n.seed * 0.00019) * 0.2) * (1 + 0.12 * Math.min(3, n.gain)), A = [s1, T, size, n.g], B = [l[0], l[1], 0.42 + fr(n.seed * 0.00057) * 0.4, n.glow];
      if (here) { k.P.push(p.x, p.y, p.z); k.A.push(...A); k.B.push(...B); k.C.push(h[0].r, h[0].g, h[0].b); k.E.push(h[1].r, h[1].g, h[1].b); } hp.push(p.x, p.y, p.z); ha.push(...A); hb.push(...B);
      const q = this.heaven(n), d = dirOf(q.az, q.el); S.d.push(d.x, d.y, d.z); S.c.push(h[2].r, h[2].g, h[2].b); S.a.push(s1, here ? 1 : 0, fr(n.seed * 0.00019), n.g); S.l.push(n.glow);
    }
    this.flowers.forEach((m, i) => { const g = m.geometry as THREE.InstancedBufferGeometry, k = by[i]; setInst(g, 'iPos', new Float32Array(k.P), 3); setInst(g, 'iA', new Float32Array(k.A), 4); setInst(g, 'iB', new Float32Array(k.B), 4); setInst(g, 'iCol', new Float32Array(k.C), 3); setInst(g, 'iDeep', new Float32Array(k.E), 3); g.instanceCount = k.P.length / 3; });
    const hg = this.hearts.geometry; setPts(hg, 'position', new Float32Array(hp), 3); setPts(hg, 'iA', new Float32Array(ha), 4); setPts(hg, 'iB', new Float32Array(hb), 4); hg.setDrawRange(0, hp.length / 3);
    const sg = this.stars.geometry as THREE.InstancedBufferGeometry; setInst(sg, 'iDir', new Float32Array(S.d), 3); setInst(sg, 'iCol', new Float32Array(S.c), 3); setInst(sg, 'iA', new Float32Array(S.a), 4); setInst(sg, 'iLit', new Float32Array(S.l), 1); sg.instanceCount = S.l.length;
    const a = { f: [] as number[], t: [] as number[] }, b = { f: [] as number[], t: [] as number[] }, c: number[] = [], g: number[] = [];
    for (const t of this.threads) { if (t.g <= 0 || !t.a) continue; const fade = Math.min(t.from.g, 1) * (t.to.gone ? t.to.g : 1); const p = this.headOf(t.from), q = this.headOf({ ...t.to, g: 1 }), x = this.heaven(t.from), y = this.heaven(t.to); a.f.push(p.x, p.y, p.z); a.t.push(q.x, q.y, q.z); b.f.push(...dirOf(x.az, x.el).toArray()); b.t.push(...dirOf(y.az, y.el).toArray()); const h = HUES[t.from.hue % HUES.length][2]; c.push(h.r * fade, h.g * fade, h.b * fade); g.push(ease(t.g), t.a); }
    for (const [m, s] of [[this.tG, a], [this.tS, b]] as const) { const G = m.geometry as THREE.InstancedBufferGeometry; setInst(G, 'iFrom', new Float32Array(s.f), 3); setInst(G, 'iTo', new Float32Array(s.t), 3); setInst(G, 'iCol', new Float32Array(c), 3); setInst(G, 'iG', new Float32Array(g), 2); G.instanceCount = g.length / 2; }
  }
}
