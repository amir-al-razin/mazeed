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

type Pt = { x: number; y: number };
function light(c: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) {
  if (r <= 0.1 || a <= 0) return; const g = c.createRadialGradient(x, y, 0, x, y, r * 4); g.addColorStop(0, `rgba(255,232,190,${0.42 * a})`); g.addColorStop(0.4, `rgba(255,214,160,${0.1 * a})`); g.addColorStop(1, 'rgba(255,214,160,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 4, 0, 6.3); c.fill(); c.fillStyle = `rgba(255,248,232,${a})`; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
}
/** Written words gather into one small light, and the light goes to its place: down into the ground, or up among the stars. */
export class Ritual {
  running = false; private skip = false; private c: CanvasRenderingContext2D;
  constructor(private cv: HTMLCanvasElement) {
    this.c = cv.getContext('2d')!; addEventListener('keydown', (e) => { if (this.running && (e.key === 'Escape' || e.key === 'Enter')) this.skip = true; }); addEventListener('pointerdown', () => { if (this.running) this.skip = true; });
  }
  private play(ms: number, f: (t: number) => void) {
    return new Promise<void>((done) => { const t0 = performance.now(); const step = (now: number) => { const t = this.skip ? 1 : clamp((now - t0) / ms); this.c.clearRect(0, 0, innerWidth, innerHeight); f(t); t < 1 ? requestAnimationFrame(step) : done(); }; requestAnimationFrame(step); });
  }
  async plant(glyphs: Glyph[], target: () => Pt, up: boolean) {
    const d = Math.min(2, devicePixelRatio || 1), c = this.c; this.skip = false; this.running = true; this.cv.width = innerWidth * d; this.cv.height = innerHeight * d; c.setTransform(d, 0, 0, d, 0, 0); this.cv.hidden = false;
    const G = { x: innerWidth / 2, y: innerHeight * (up ? 0.6 : 0.34) }, n = glyphs.length || 1, trail: Pt[] = [];
    await this.play(2400, (t) => {
      glyphs.forEach((g, i) => {
        const q = clamp((t - (i / n) * 0.42) / 0.56); if (q >= 1) return; const e = easeInOut(q), dx = g.x - G.x, dy = g.y - G.y, r = Math.hypot(dx, dy) * (1 - e), a = Math.atan2(dy, dx) + e * e * 2.8, s = lerp(1, 0.12, Math.pow(e, 1.6));
        c.save(); c.translate(G.x + Math.cos(a) * r, G.y + Math.sin(a) * r - Math.sin(q * Math.PI) * 14); c.rotate(e * e * 1.6); c.scale(s, s); c.font = g.font; c.direction = g.dir; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fdf1da'; c.globalAlpha = clamp((1 - q) * 5); c.fillText(g.s, 0, 0); c.restore();
      });
      light(c, G.x, G.y, 4.6 * easeOut(clamp((t - 0.3) / 0.65)), 1);
    });
    await this.play(360, (t) => light(c, G.x, G.y + (up ? 7 : -7) * Math.sin(t * Math.PI * 0.5), 4.6, 1));
    await this.play(up ? 1500 : 1250, (t) => {
      const T = target(), e = up ? easeInOut(t) : t * t, y0 = G.y + (up ? 7 : -7), x = lerp(G.x, T.x, lerp(t, e, 0.5)) + Math.sin(t * Math.PI * 2) * (up ? 16 : 9) * (1 - t), y = lerp(y0, T.y, e); trail.push({ x, y }); if (trail.length > 16) trail.shift();
      trail.forEach((p, i) => { c.fillStyle = `rgba(255,226,176,${(i / trail.length) * 0.22})`; c.beginPath(); c.arc(p.x, p.y, (i / trail.length) * 2.6, 0, 6.3); c.fill(); }); light(c, x, y, lerp(4.6, 2.4, t), 1);
    });
    c.clearRect(0, 0, innerWidth, innerHeight); this.cv.hidden = true; this.running = false;
  }
}
