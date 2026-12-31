import { LIGHTS, type Light, type LightName } from './light';
import { bounds, drawPlant, reach, accentOf, type PlantLook } from './plants';
import { drawVine, drawWater, inWater, makeVine, tuftTile, type Vine } from './ground';
import { clamp, easeInOut, easeOut, lerp, rng } from './util';

export interface Plant {
  id: string; look: PlantLook; x: number; y: number;
  text: string; lang: string; en?: string; date?: number; fromOther?: boolean; mine?: boolean; shared?: boolean;
  parent?: string; chain?: number; step?: number;
  g: number; grow?: { t0: number; dur: number };
  gx: number; growX?: number;
  rise: number; riseAt?: number;
  imp: number; vel: number;
  sprite?: { cv: HTMLCanvasElement; key: string; k: number };
}
export interface VineLink { from: string; to: string; vine: Vine; g: number; t0?: number; dur: number }
export interface World { name: 'shared' | 'mine'; plants: Plant[]; vines: VineLink[]; cam: { x: number; y: number; z: number }; hw: number; hh: number }
interface Petal { x: number; y: number; vx: number; vy: number; a: number; va: number; col: string; t: number; life: number; s: number }
interface Ring { x: number; y: number; t0: number }

const POKE = 30; // trees may break the painted frame by this much
const BASE = 16;
export const isTree = (s: string) => s === 'cypress' || s === 'almond' || s === 'pomegranate';

export class Scene {
  light: Light = LIGHTS.day; lightName: LightName = 'day';
  world!: World;
  w = 0; h = 0; dpr = 1; base = 1;
  time = 0; paused = false; reduced = false;
  onFrame: ((now: number) => void)[] = [];
  /** Screen rectangle kept clear of plants, for the opening page. */
  clearing: { x: number; y: number; w: number; h: number } | null = null;
  private gc: CanvasRenderingContext2D; private pc: CanvasRenderingContext2D;
  private pat!: CanvasPattern; private petals: Petal[] = []; private rings: Ring[] = [];
  private glideTo: { x0: number; y0: number; z0: number; x: number; y: number; z: number; t0: number; dur: number; done?: () => void } | null = null;
  private dirty = true; private last = 0; private lastDraw = 0;

  constructor(public host: HTMLElement, private ground: HTMLCanvasElement, private plantsCv: HTMLCanvasElement) {
    this.gc = ground.getContext('2d', { alpha: false })!; this.pc = plantsCv.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    requestAnimationFrame(this.frame);
  }
  resize() {
    const r = this.host.getBoundingClientRect(); if (!r.width) return;
    this.w = r.width; this.h = r.height; this.dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    this.base = clamp(0.9 + (Math.sqrt(r.width * r.height) - 500) / 1750, 0.84, 1.45);
    this.ground.width = Math.round(r.width * this.dpr); this.ground.height = Math.round(r.height * this.dpr);
    this.plantsCv.width = this.ground.width; this.plantsCv.height = Math.round((r.height + POKE) * this.dpr);
    this.makePattern(); if (this.world) this.world.cam = this.clampCam(this.world.cam);
    this.dirty = true;
  }
  private makePattern() { this.pat = this.gc.createPattern(tuftTile(this.light, this.dpr * this.base), 'repeat')!; }
  setLight(n: LightName) { this.lightName = n; this.light = LIGHTS[n]; this.makePattern(); this.dirty = true; }
  setWorld(w: World) { this.world = w; this.glideTo = null; this.petals = []; this.rings = []; w.cam = this.clampCam(w.cam); this.dirty = true; }
  redraw() { this.dirty = true; }

  // ----- camera -----
  zoom() { return this.world.cam.z * this.base; }
  clampCam(c: { x: number; y: number; z: number }) {
    const z = c.z * this.base, mx = Math.max(0, this.world.hw - this.w / 2 / z), my = Math.max(0, this.world.hh - this.h / 2 / z);
    return { x: clamp(c.x, -mx, mx), y: clamp(c.y, -my, my), z: c.z };
  }
  toScreen(x: number, y: number) { const c = this.world.cam, z = this.zoom(); return { x: (x - c.x) * z + this.w / 2, y: (y - c.y) * z + this.h / 2 }; }
  toWorld(x: number, y: number) { const c = this.world.cam, z = this.zoom(); return { x: (x - this.w / 2) / z + c.x, y: (y - this.h / 2) / z + c.y }; }
  pan(dx: number, dy: number) {
    this.glideTo = null; const c = this.world.cam, z = this.zoom();
    this.world.cam = this.clampCam({ x: c.x - dx / z, y: c.y - dy / z, z: c.z }); this.dirty = true;
  }
  glide(x: number, y: number, z = this.world.cam.z, dur = 1800): Promise<void> {
    const c = this.world.cam, to = this.clampCam({ x, y, z });
    if (this.reduced || dur === 0) { this.world.cam = to; this.dirty = true; return Promise.resolve(); }
    return new Promise((done) => { this.glideTo = { x0: c.x, y0: c.y, z0: c.z, ...to, t0: performance.now(), dur, done }; });
  }
  get gliding() { return !!this.glideTo; }

  // ----- garden -----
  byId(id: string) { return this.world.plants.find((p) => p.id === id); }
  sprout(p: Plant, delay = 0, dur = 4200) {
    if (this.reduced) { p.g = 1; p.rise = 0; p.riseAt = performance.now() + delay; } else { p.g = 0; p.rise = 1; p.grow = { t0: performance.now() + delay, dur }; }
    this.world.plants.push(p); this.world.plants.sort((a, b) => a.y - b.y); this.dirty = true;
  }
  link(from: Plant, to: Plant, animate = true, dur = 2600) {
    const v: VineLink = { from: from.id, to: to.id, vine: makeVine(from.x, from.y, to.x, to.y, to.look.seed), g: 1, dur };
    if (animate && !this.reduced) { v.g = 0; v.t0 = performance.now(); }
    this.world.vines.push(v); this.dirty = true;
  }
  addVine(id: string, vine: Vine, dur: number, delay = 0) { this.world.vines.push({ from: id, to: id, vine, g: this.reduced ? 1 : 0, t0: this.reduced ? undefined : performance.now() + delay, dur }); this.dirty = true; }
  /** One more bloom on a plant that reminded someone. */
  increase(p: Plant) { p.look = { ...p.look, extra: Math.min(6, p.look.extra + 1) }; p.sprite = undefined; if (!this.reduced) { p.gx = 0; p.growX = performance.now(); } this.dirty = true; }
  impulse(x: number, y: number, power: number) {
    if (this.reduced) return;
    for (const p of this.world.plants) { const dx = p.x - x, d = Math.hypot(dx, (p.y - y) * 1.3); if (d < 190 && d > 1) p.vel += (dx >= 0 ? 1 : -1) * power * (1 - d / 190); }
  }
  breeze(x: number, y: number, v: number) { if (!this.reduced && !this.paused) for (const p of this.world.plants) { const d = Math.hypot(p.x - x, p.y - 45 - y); if (d < 66) p.vel += clamp(v, -30, 30) * 0.0007 * (1 - d / 66); } }
  ring(x: number, y: number) { if (!this.reduced) this.rings.push({ x, y, t0: performance.now() }); }
  shed(p: Plant, n: number) {
    if (this.reduced) return; const col = accentOf(p.look.species, p.look.hue), R = rng(p.look.seed + n);
    for (let i = 0; i < n; i++) this.petals.push({ x: p.x + (R() - 0.5) * 50, y: p.y - reach(p.look.species) * (0.7 + R() * 0.4), vx: 6 + R() * 16, vy: 9 + R() * 10, a: R() * 6, va: (R() - 0.5) * 3, col, t: 0, life: 4 + R() * 2.5, s: 3 + R() * 1.6 });
  }
  riseAll(from: { x: number; y: number }, speed = 1.5) {
    const now = performance.now();
    for (const p of this.world.plants) { if (this.reduced) { p.rise = 1; continue; } p.rise = 0; p.riseAt = now + Math.hypot(p.x - from.x, p.y - from.y) * speed + 80; }
    for (const v of this.world.vines) if (!this.reduced) { v.g = 0; v.t0 = now + Math.hypot(v.vine.main[0][0] - from.x, v.vine.main[0][1] - from.y) * speed; v.dur = 2200; }
    this.dirty = true;
  }
  inView(p: Plant, m = 0) { const s = this.toScreen(p.x, p.y); return s.x > m && s.x < this.w - m && s.y > m && s.y < this.h - 8; }
  head(p: Plant) { return this.toScreen(p.x, p.y - reach(p.look.species)); }
  hit(sx: number, sy: number): Plant | null {
    const w = this.toWorld(sx, sy); let best: Plant | null = null, bd = 1e9;
    for (const p of this.world.plants) {
      if (p.g < 0.9) continue; const r = reach(p.look.species), half = Math.max(30, bounds(p.look.species).w * 0.27);
      if (Math.abs(w.x - p.x) > half || w.y > p.y + 10 || w.y < p.y - r - 16) continue;
      const d = Math.abs(w.x - p.x) + Math.abs(w.y - (p.y - r * 0.6)) * 0.5; if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  free(x: number, y: number, min: number, tree = false) {
    if (inWater(x, y, 15)) return false; const { hw, hh } = this.world;
    if (Math.abs(x) > hw - 52 || y < -hh + 104 || y > hh - 26) return false;
    return !this.world.plants.some((p) => {
      const dx = Math.abs(p.x - x), dy = p.y - y;
      if (Math.hypot(dx, dy * 1.35) < min) return true;
      return dx < 46 && ((isTree(p.look.species) && dy > 0 && dy < 150) || (tree && dy < 0 && dy > -150)); // nobody stands hidden behind a tree
    });
  }
  /** Nearest open earth to a point, searched outward in a sunflower spiral. */
  spotNear(x: number, y: number, r0 = 0, min = 66, tree = false) {
    for (let m = min; m > 20; m -= 11) for (let i = 0; i < 420; i++) {
      const a = i * 2.39996 + 0.9, r = r0 + 9 * Math.sqrt(i), px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.8;
      if (this.free(px, py, m, tree)) return { x: px, y: py };
    }
    return { x, y };
  }

  // ----- drawing -----
  private sprite(p: Plant, k: number) {
    const key = `${this.lightName}|${p.look.extra}`;
    if (p.sprite?.key === key && p.sprite.k >= k * 0.99) return p.sprite.cv;
    if (this.budget <= 0) { this.dirty = true; return p.sprite?.cv ?? null; } this.budget--;
    const b = bounds(p.look.species), cv = document.createElement('canvas');
    cv.width = Math.ceil(b.w * k); cv.height = Math.ceil(b.h * k); const c = cv.getContext('2d')!;
    c.setTransform(k, 0, 0, k, (b.w / 2) * k, (b.h - BASE) * k); drawPlant(c, this.light, p.look, 1);
    p.sprite = { cv, key, k }; return cv;
  }
  private budget = 0;
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    if (!this.world || document.hidden) { this.last = now; return; }
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const W = this.world, still = this.paused || this.reduced; let active = this.dirty;
    if (!still) this.time += dt;
    const g = this.glideTo;
    if (g) {
      const t = (now - g.t0) / g.dur, e = easeInOut(t), nx = lerp(g.x0, g.x, e), ny = lerp(g.y0, g.y, e);
      W.cam = { x: nx, y: ny, z: lerp(g.z0, g.z, e) }; active = true;
      if (t >= 1) { this.glideTo = null; g.done?.(); }
    }
    for (const p of W.plants) {
      if (p.grow) { p.g = clamp((now - p.grow.t0) / p.grow.dur); active = true; if (p.g >= 1) p.grow = undefined; }
      if (p.growX !== undefined) { p.gx = clamp((now - p.growX) / 2400); active = true; if (p.gx >= 1) p.growX = undefined; }
      if (p.riseAt !== undefined) { p.rise = clamp((now - p.riseAt) / 1000); active = true; if (p.rise >= 1) p.riseAt = undefined; }
      if (Math.abs(p.vel) > 1e-4 || Math.abs(p.imp) > 1e-4) { p.vel += (-p.imp * 26 - p.vel * 3.4) * dt; p.imp = clamp(p.imp + p.vel * dt, -0.5, 0.5); active = true; }
    }
    for (const v of W.vines) if (v.t0 !== undefined) { v.g = clamp((now - v.t0) / v.dur); active = true; if (v.g >= 1) v.t0 = undefined; }
    if (this.petals.length || this.rings.length) active = true;
    for (const f of this.onFrame) f(now);
    // Ambient sway and water run at half rate to spare the battery; anything growing gets every frame.
    if (!active && (still || now - this.lastDraw < 32)) return;
    this.pace(now - this.lastDraw, active);
    this.lastDraw = now; this.dirty = false; this.draw(now, dt, still, active || ++this.beat % 3 === 0);
  };
  private beat = 0; private slow = 0; private maxDpr = 2;
  /** On a phone that cannot keep up, trade a little sharpness for smoothness. */
  private pace(gap: number, active: boolean) {
    if (gap > 400 || this.maxDpr <= 1) return;
    this.slow = Math.max(0, this.slow + (gap > 85 ? 5 : gap > (active ? 30 : 52) ? 1 : -1));
    if (this.slow > 45) { this.slow = 0; this.maxDpr = this.maxDpr > 1.5 ? 1.5 : 1; this.resize(); }
  }
  private drawGround(now: number, k: number, ox: number, oy: number) {
    const { gc, light: L, world: W, w, h } = this, z = this.zoom(), cam = W.cam;
    this.pat.setTransform(new DOMMatrix([cam.z, 0, 0, cam.z, ox, oy]));
    gc.setTransform(1, 0, 0, 1, 0, 0); gc.fillStyle = this.pat; gc.fillRect(0, 0, this.ground.width, this.ground.height);
    gc.setTransform(k, 0, 0, k, ox, oy);
    const v = { x0: cam.x - w / 2 / z, x1: cam.x + w / 2 / z, y0: cam.y - h / 2 / z, y1: cam.y + h / 2 / z };
    for (const l of W.vines) { const b = l.vine.box; if (l.g > 0 && b[0] < v.x1 && b[2] > v.x0 && b[1] < v.y1 && b[3] > v.y0) drawVine(gc, L, l.vine, l.g); }
    drawWater(gc, L, v, this.time);
    this.rings = this.rings.filter((r) => {
      const t = (now - r.t0) / 2600; if (t >= 1) return false;
      gc.strokeStyle = L.stone;
      for (let i = 0; i < 4; i++) { const q = clamp(t * 1.5 - i * 0.13); if (q <= 0 || q >= 1) continue; gc.globalAlpha = 1 - q; gc.lineWidth = 2.4 * (1 - q) + 0.5; gc.beginPath(); gc.ellipse(r.x, r.y, easeOut(q) * 128, easeOut(q) * 74, 0, 0, 7); gc.stroke(); }
      gc.globalAlpha = 1; return true;
    });
  }
  private draw(now: number, dt: number, still: boolean, ground = true) {
    const { pc, light: L, world: W, w, h, dpr } = this, z = this.zoom(), k = z * dpr, cam = W.cam;
    const ox = (w / 2 - cam.x * z) * dpr, oy = (h / 2 - cam.y * z) * dpr;
    if (ground) this.drawGround(now, k, ox, oy);
    const v = { x0: cam.x - w / 2 / z, x1: cam.x + w / 2 / z, y0: cam.y - h / 2 / z, y1: cam.y + h / 2 / z };
    const poy = oy + POKE * dpr; this.budget = 5;
    pc.setTransform(1, 0, 0, 1, 0, 0); pc.clearRect(0, 0, this.plantsCv.width, this.plantsCv.height);
    const near = Math.max(cam.z, this.glideTo?.z ?? 0) > 1.12 ? 1.7 : 1, sk = this.base * dpr * near, C = this.clearing;
    for (const p of W.plants) {
      const b = bounds(p.look.species);
      if (p.x + b.w / 2 < v.x0 || p.x - b.w / 2 > v.x1 || p.y - b.h > v.y1 || p.y < v.y0 + 3) {
        if (p.sprite && (near === 1 || p.sprite.k > this.base * dpr * 1.2) && Math.hypot(p.x - cam.x, p.y - cam.y) > 900) p.sprite = undefined; // let far bitmaps go
        continue;
      }
      if (p.g <= 0 || p.rise <= 0) continue;
      if (C) { const s = this.toScreen(p.x, p.y), r = reach(p.look.species) * z, hw = b.w * 0.36 * z; if (s.x + hw > C.x && s.x - hw < C.x + C.w && s.y > C.y && s.y - r < C.y + C.h) continue; }
      let lean = p.imp;
      if (!this.reduced) { const t = this.time, gust = Math.max(0, Math.sin(t * 0.32 - p.x * 0.0042 + p.y * 0.001)); lean += Math.sin(t * 1.05 + p.x * 0.013 + p.y * 0.009) * 0.016 + Math.pow(gust, 5) * 0.075; }
      const r = p.rise < 1 ? easeOut(p.rise) : 1;
      pc.setTransform(k * lerp(0.7, 1, r), 0, -lean * k, k * r, ox + p.x * k, poy + p.y * k);
      // A plant may break the frame only if all of it fits in the margin; otherwise the frame crops it.
      const crop = (p.y - b.h * 0.94 - v.y0) * z < -POKE;
      if (crop) { pc.save(); const m = pc.getTransform(); pc.setTransform(1, 0, 0, 1, 0, 0); pc.beginPath(); pc.rect(0, POKE * dpr, this.plantsCv.width, this.plantsCv.height); pc.clip(); pc.setTransform(m); }
      if (p.g < 1 || p.gx < 1) drawPlant(pc, L, p.look, p.g, p.gx);
      else { const s = this.sprite(p, sk); if (s) pc.drawImage(s, -b.w / 2, -(b.h - BASE), b.w, b.h); else this.dirty = true; }
      if (crop) pc.restore();
    }
    this.petals = this.petals.filter((q) => {
      if (!still) { q.t += dt; q.x += (q.vx + Math.sin(q.t * 2 + q.a) * 14) * dt; q.y += q.vy * dt; q.a += q.va * dt; }
      if (q.t > q.life) return false; const a = Math.min(1, (q.life - q.t) * 1.2, q.t * 4);
      pc.setTransform(k, 0, 0, k, ox + q.x * k, poy + q.y * k); pc.rotate(q.a); pc.scale(1, 0.55 + 0.45 * Math.sin(q.t * 2.4 + q.a)); pc.globalAlpha = a;
      pc.beginPath(); pc.moveTo(0, q.s); pc.bezierCurveTo(-q.s * 1.1, 0, -q.s * 0.7, -q.s, 0, -q.s * 0.8); pc.bezierCurveTo(q.s * 0.7, -q.s, q.s * 1.1, 0, 0, q.s); pc.fillStyle = q.col; pc.fill(); pc.globalAlpha = 1; return true;
    });
  }
}
