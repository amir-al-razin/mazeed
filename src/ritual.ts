import type { Plant, Scene } from './scene';
import { accentOf } from './plants';
import { clamp, easeInOut, easeOut, lerp } from './util';

interface Glyph { s: string; x: number; y: number; font: string; col: string; dir: CanvasDirection }
/** Measure the written words where they stand, so they can be lifted off the page. Joined scripts move word by word. */
export function lift(node: HTMLElement): Glyph[] {
  const cs = getComputedStyle(node), out: Glyph[] = [], walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent || '', joined = /[\u0590-\u0fff]/.test(text) || text.length > 130, re = joined ? /\S+/g : /\S/gu;
    for (const m of text.matchAll(re)) {
      const r = document.createRange(); r.setStart(n, m.index!); r.setEnd(n, m.index! + m[0].length); const b = r.getBoundingClientRect();
      if (b.width) out.push({ s: m[0], x: b.left + b.width / 2, y: b.top + b.height / 2, font, col: cs.color, dir: cs.direction as CanvasDirection });
    }
  }
  return out;
}
/** A seed drawn as a boteh, the curled teardrop of woven borders. */
export function drawSeed(c: CanvasRenderingContext2D, x: number, y: number, s: number, a: number, col: string, ink: string) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s); c.lineJoin = 'round';
  const path = () => { c.beginPath(); c.moveTo(7, -20); c.bezierCurveTo(-1, -19, -11, -7, -11, 4); c.bezierCurveTo(-11, 12, -5, 16, 1, 16); c.bezierCurveTo(8, 16, 12, 10, 11, 4); c.bezierCurveTo(10, -4, 0, -6, 1, -13); c.bezierCurveTo(1.5, -17, 4, -19, 7, -20); c.closePath(); };
  path(); c.lineWidth = 5; c.strokeStyle = ink; c.stroke(); c.lineWidth = 3; c.strokeStyle = '#d9a441'; c.stroke(); c.fillStyle = col; c.fill(); c.lineWidth = 0.9; c.strokeStyle = ink; c.stroke();
  c.beginPath(); c.ellipse(0, 5, 5, 6.4, 0, 0, 7); c.fillStyle = '#f8efdd'; c.fill(); c.stroke();
  for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(Math.cos(i * 1.047) * 2.9, 5 + Math.sin(i * 1.047) * 3.6, 1, 0, 7); c.fillStyle = col; c.fill(); }
  c.beginPath(); c.arc(0, 5, 1.4, 0, 7); c.fillStyle = '#d9a441'; c.fill(); c.restore();
}

export class Ritual {
  private c: CanvasRenderingContext2D; private skip = false;
  running = false;
  constructor(private scene: Scene, private cv: HTMLCanvasElement) {
    this.c = cv.getContext('2d')!;
    addEventListener('keydown', (e) => { if (this.running && (e.key === 'Escape' || e.key === 'Enter')) this.skip = true; });
    addEventListener('pointerdown', () => { if (this.running) this.skip = true; });
  }
  private begin() { const d = Math.min(2, devicePixelRatio || 1); this.cv.width = innerWidth * d; this.cv.height = innerHeight * d; this.c.setTransform(d, 0, 0, d, 0, 0); this.cv.hidden = false; }
  private play(dur: number, f: (t: number) => void) {
    return new Promise<void>((done) => { const t0 = performance.now(); const step = (now: number) => { const t = this.skip ? 1 : clamp((now - t0) / dur); this.c.clearRect(0, 0, innerWidth, innerHeight); f(t); t < 1 ? requestAnimationFrame(step) : done(); }; requestAnimationFrame(step); });
  }
  /** Words gather into a seed, the seed hangs, falls, and touches the ground. */
  async plant(glyphs: Glyph[], p: Plant) {
    const S = this.scene; if (S.reduced) return;
    this.skip = false; this.running = true; this.begin();
    const host = () => S.host.getBoundingClientRect(), col = accentOf(p.look.species, p.look.hue), ink = '#2a1714', c = this.c;
    const target = () => { const s = S.toScreen(p.x, p.y), r = host(); return { x: s.x + r.left, y: s.y + r.top }; };
    const h0 = host(), G = { x: h0.left + h0.width / 2, y: h0.top + Math.min(h0.height * 0.27, 230) }, n = glyphs.length || 1;
    await this.play(2300, (t) => {
      glyphs.forEach((g, i) => {
        const d = (i / n) * 0.42, q = clamp((t - d) / 0.56); if (q >= 1) return;
        const e = easeInOut(q), dx = g.x - G.x, dy = g.y - G.y, r = Math.hypot(dx, dy) * (1 - e), a = Math.atan2(dy, dx) + e * e * 3.6;
        const up = Math.sin(q * Math.PI) * -18, s = lerp(1, 0.22, Math.pow(e, 1.8));
        c.save(); c.translate(G.x + Math.cos(a) * r, G.y + Math.sin(a) * r + up); c.rotate(e * e * 2.4); c.scale(s, s);
        c.font = g.font; c.direction = g.dir; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = S.lightName === 'dusk' || S.lightName === 'night' ? '#fbf1dc' : ink;
        c.globalAlpha = clamp((1 - q) * 6); c.fillText(g.s, 0, 0); c.restore();
      });
      const k = easeOut(clamp((t - 0.42) / 0.55)); if (k > 0) drawSeed(c, G.x, G.y, k * 2, lerp(-2.6, 0, k), col, ink);
    });
    await this.play(420, (t) => drawSeed(c, G.x, G.y - Math.sin(t * Math.PI * 0.5) * 12, 2, Math.sin(t * Math.PI) * -0.16, col, ink));
    await this.play(780, (t) => {
      const T = target(), e = t * t, x = lerp(G.x, T.x, lerp(t, e, 0.4)) + Math.sin(t * Math.PI * 2) * 10 * (1 - t), y = lerp(G.y - 12, T.y - 8, e);
      drawSeed(c, x, y, lerp(2, 0.95, t), Math.sin(t * 7) * 0.22 * (1 - t), col, ink);
    });
    c.clearRect(0, 0, innerWidth, innerHeight); this.cv.hidden = true;
    S.ring(p.x, p.y); S.impulse(p.x, p.y, 1.1); this.running = false;
  }
  /** A small seed carried from someone's plant to your garden's name in the header. */
  async carry(from: { x: number; y: number }, to: { x: number; y: number }, col: string) {
    if (this.scene.reduced || this.running) return; this.skip = false; this.begin();
    await this.play(1250, (t) => {
      const e = easeInOut(t), mx = (from.x + to.x) / 2 - 60, my = Math.min(from.y, to.y) - 40, u = 1 - e;
      const pos = (v: number) => ({ x: (1 - v) ** 2 * from.x + 2 * (1 - v) * v * mx + v * v * to.x, y: (1 - v) ** 2 * from.y + 2 * (1 - v) * v * my + v * v * to.y }), q = pos(e);
      drawSeed(this.c, q.x, q.y, lerp(0.35, 0.72, Math.sin(Math.PI * clamp(e, 0, 0.85))) * (u < 0.08 ? u / 0.08 : 1), e * 6.28, col, '#2a1714');
    });
    this.c.clearRect(0, 0, innerWidth, innerHeight); this.cv.hidden = true;
  }
}
