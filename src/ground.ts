import type { Light } from './light';
import { rng, lerp, type Rng } from './util';

type C = CanvasRenderingContext2D;
type Pt = [number, number];
export const CHANNEL = 21, POOL = 86, KERB = 9;

export const inWater = (x: number, y: number, pad = 0) =>
  Math.abs(x) < CHANNEL + KERB + pad || Math.abs(y) < CHANNEL + KERB + pad || Math.hypot(x, y) < POOL * 1.12 + KERB + pad;

/** Regular tufts on flat colour, the way painted meadows are filled in miniatures. */
export function tuftTile(L: Light, scale: number): HTMLCanvasElement {
  const W = 336, H = 288, cv = document.createElement('canvas');
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
  const c = cv.getContext('2d')!; c.scale(cv.width / W, cv.height / H);
  c.fillStyle = L.ground; c.fillRect(0, 0, W, H);
  const R = rng(41); c.lineCap = 'round';
  for (let r = 0; r < 6; r++) for (let q = 0; q < 6; q++) {
    const x = q * 56 + (r % 2 ? 28 : 4) + 12 + R() * 8, y = r * 48 + 26 + R() * 8, k = R();
    if (k < 0.16) {
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + [0, -3.6, 3.6][i], y - [6, 0, 0][i], 1.7, 0, 7); c.fillStyle = L.tuftHi; c.fill(); }
      continue;
    }
    if (k > 0.8) { // small wild flowers, part of the meadow rather than anyone's plant
      const col = L.wild[Math.floor(R() * L.wild.length)];
      c.strokeStyle = L.tuft; c.lineWidth = 1.5;
      for (const [dx, h] of [[-6, 9], [0, 14], [6, 10]]) {
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + dx * 0.3, y - h * 0.6, x + dx, y - h); c.stroke();
        for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(x + dx + Math.cos(i * 1.257) * 2, y - h + Math.sin(i * 1.257) * 2, 1.45, 0, 7); c.fillStyle = col; c.fill(); }
        c.beginPath(); c.arc(x + dx, y - h, 0.9, 0, 7); c.fillStyle = L.vine; c.fill();
      }
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + s * 5, y - 5, x + s * 11, y - 3); c.stroke(); }
      continue;
    }
    c.strokeStyle = L.tuft; c.lineWidth = 1.7;
    const n = 4 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * 2 - 1, h = 12 - Math.abs(s) * 5 + R() * 3;
      c.beginPath(); c.moveTo(x + s * 2, y); c.quadraticCurveTo(x + s * 3, y - h * 0.7, x + s * 9, y - h); c.stroke();
    }
  }
  return cv;
}

const star = (c: C, r: number) => {
  c.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * 0.94 : r * 1.12;
    c.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  c.closePath();
};
export function drawWater(c: C, L: Light, view: { x0: number; y0: number; x1: number; y1: number }, t: number) {
  const { x0, y0, x1, y1 } = view, k = CHANNEL + KERB;
  const kerb = (vertical: boolean) => {
    const draw = (off: number, w: number, col: string, dash?: number[]) => {
      c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []);
      for (const s of [-1, 1]) {
        c.beginPath();
        if (vertical) { c.moveTo(s * off, Math.floor(y0 / 24) * 24); c.lineTo(s * off, y1); } else { c.moveTo(Math.floor(x0 / 24) * 24, s * off); c.lineTo(x1, s * off); }
        c.stroke();
      }
      c.setLineDash([]);
    };
    draw(CHANNEL + KERB / 2, KERB, L.stone);
    draw(CHANNEL + KERB / 2, 3.4, L.tile, [8, 16]);
    draw(CHANNEL + KERB / 2, 3.4, L.waterDeep, [3, 21]);
    draw(CHANNEL, 1, L.stoneInk); draw(k, 1, L.stoneInk);
  };
  const vis = x0 < k && x1 > -k, hor = y0 < k && y1 > -k;
  if (vis) { c.fillStyle = L.water; c.fillRect(-CHANNEL, y0, CHANNEL * 2, y1 - y0); kerb(true); }
  if (hor) { c.fillStyle = L.water; c.fillRect(x0, -CHANNEL, x1 - x0, CHANNEL * 2); kerb(false); }
  if (vis) { c.fillStyle = L.water; c.fillRect(-CHANNEL, -k, CHANNEL * 2, k * 2); }

  // Ripples: short nested arcs that travel outward from the pool.
  c.strokeStyle = L.ripple; c.lineWidth = 1.1; c.lineCap = 'round'; c.globalAlpha = 0.75;
  const flow = (t * 7) % 26;
  const arcs = (len0: number, len1: number, put: (d: number) => void) => { for (let d = Math.max(POOL, Math.floor(len0 / 26) * 26) + flow; d < len1; d += 26) put(d); };
  const wave = (x: number, y: number, a: number) => {
    c.save(); c.translate(x, y); c.rotate(a);
    for (const [r, w] of [[13, 0.75], [8, 0.7]]) { c.beginPath(); c.arc(0, 8, r, -Math.PI / 2 - w, -Math.PI / 2 + w); c.stroke(); }
    c.restore();
  };
  if (vis) { arcs(y0, y1, (d) => wave(Math.sin(d) * 5, d, Math.PI)); arcs(-y1, -y0, (d) => wave(Math.sin(d * 2) * 5, -d, 0)); }
  if (hor) { arcs(x0, x1, (d) => wave(d, Math.cos(d) * 5, Math.PI / 2)); arcs(-x1, -x0, (d) => wave(-d, Math.sin(d) * 5, -Math.PI / 2)); }
  c.globalAlpha = 1;

  if (x0 < 120 && x1 > -120 && y0 < 120 && y1 > -120) {
    star(c, POOL + KERB); c.fillStyle = L.stone; c.fill(); c.strokeStyle = L.stoneInk; c.lineWidth = 1; c.stroke();
    star(c, POOL + KERB / 2); c.strokeStyle = L.tile; c.lineWidth = 3.4; c.setLineDash([8, 10]); c.stroke(); c.setLineDash([]);
    star(c, POOL); c.fillStyle = L.water; c.fill(); c.strokeStyle = L.stoneInk; c.lineWidth = 1; c.stroke();
    c.save(); star(c, POOL - 1); c.clip();
    c.strokeStyle = L.ripple; c.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) {
      const q = ((t * 0.09 + i / 5) % 1), r = 10 + q * POOL * 1.05; c.globalAlpha = 0.85 * (1 - q) * Math.min(1, q * 8);
      c.beginPath();
      for (let j = 0; j <= 64; j++) { const a = (j / 64) * Math.PI * 2, rr = r + Math.cos(a * 8 + Math.PI) * r * 0.045; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.closePath(); c.stroke();
    }
    c.globalAlpha = 1; c.restore();
    star(c, 9); c.fillStyle = L.stone; c.fill(); c.strokeStyle = L.stoneInk; c.lineWidth = 0.9; c.stroke();
    c.beginPath(); c.arc(0, 0, 3, 0, 7); c.fillStyle = L.tile; c.fill();
  }
}

/** One scroll of arabesque. It always runs from the plant that reminded to the plant that was reminded. */
export interface Vine { main: Pt[]; curls: { at: number; pts: Pt[] }[]; leaves: { at: number; x: number; y: number; a: number; s: number }[]; box: [number, number, number, number]; full?: { line: Path2D; thin: Path2D; leaf: Path2D } }
function curl(R: Rng, x: number, y: number, a: number, side: number, size: number): Pt[] {
  const pts: Pt[] = [[x, y]]; let step = size * 0.17, turn = 0.1;
  for (let i = 0; i < 30; i++) { a += side * turn; turn += 0.0165; step *= 0.968; x += Math.cos(a) * step; y += Math.sin(a) * step; pts.push([x, y]); }
  void R; return pts;
}
export function makeVine(ax: number, ay: number, bx: number, by: number, seed: number): Vine {
  const R = rng(seed), dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
  const bow = (R() > 0.5 ? 1 : -1) * Math.min(46, d * 0.3), n = 40, main: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, w = Math.sin(t * Math.PI * 2) * bow * Math.sin(t * Math.PI) * 1.2; main.push([lerp(ax, bx, t) + nx * w, lerp(ay, by, t) + ny * w]); }
  const curls: Vine['curls'] = [], leaves: Vine['leaves'] = [], count = Math.max(2, Math.min(5, Math.round(d / 48)));
  for (let i = 0; i < count; i++) {
    const at = (i + 0.7) / (count + 0.4), k = Math.floor(at * n), p = main[k], q = main[Math.min(n, k + 1)], a = Math.atan2(q[1] - p[1], q[0] - p[0]), side = i % 2 ? 1 : -1;
    const pts = curl(R, p[0], p[1], a, side, 34 + R() * 14); curls.push({ at, pts });
    for (const j of [7, 14]) { const u = pts[j], v = pts[j + 1]; leaves.push({ at: at + j * 0.012, x: u[0], y: u[1], a: Math.atan2(v[1] - u[1], v[0] - u[0]) - side * 0.7, s: 5.5 + R() * 2.5 }); }
    const e = pts[pts.length - 1]; leaves.push({ at: at + 0.32, x: e[0], y: e[1], a: 99, s: 2.8 });
  }
  const xs = [...main, ...curls.flatMap((c) => c.pts)];
  return { main, curls, leaves, box: [Math.min(...xs.map((p) => p[0])), Math.min(...xs.map((p) => p[1])), Math.max(...xs.map((p) => p[0])), Math.max(...xs.map((p) => p[1]))] };
}
/** Tendrils that spread from the foot of a newly planted seed. */
export function rootVine(x: number, y: number, seed: number): Vine {
  const R = rng(seed), curls: Vine['curls'] = [], leaves: Vine['leaves'] = [];
  for (let i = 0; i < 4; i++) {
    const a = [0.25, Math.PI - 0.25, 0.75, Math.PI - 0.75][i], side = [-1, 1, 1, -1][i], pts = curl(R, x, y, a, side, i < 2 ? 74 : 54);
    curls.push({ at: 0.05 + i * 0.08, pts });
    for (const j of [6, 12, 18]) { const u = pts[j], v = pts[j + 1]; leaves.push({ at: 0.1 + i * 0.08 + j * 0.02, x: u[0], y: u[1], a: Math.atan2(v[1] - u[1], v[0] - u[0]) - side * 0.7, s: 7.5 }); }
    const e = pts[30]; leaves.push({ at: 0.6 + i * 0.06, x: e[0], y: e[1], a: 99, s: 3.6 });
  }
  return { main: [[x, y]], curls, leaves, box: [x - 130, y - 110, x + 130, y + 110] };
}
const trace = (p: C | Path2D, pts: Pt[], n: number) => { 
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i];
    if (!i) p.moveTo(x, y); else if (i === n - 1) p.lineTo(x, y); else p.quadraticCurveTo(x, y, (x + pts[i + 1][0]) / 2, (y + pts[i + 1][1]) / 2);
  }
};
function leafPath(p: C | Path2D, l: Vine['leaves'][0], k: number) {
  const s = l.s * k; if (l.a === 99) { p.moveTo(l.x + s, l.y); p.arc(l.x, l.y, s, 0, 7); return; }
  const c = Math.cos(l.a), n = Math.sin(l.a), f = (u: number, v: number): Pt => [l.x + (u * c - v * n) * s, l.y + (u * n + v * c) * s];
  const [b1, b2, tip, b3, b4] = [f(0.4, -0.9), f(1.5, -0.7), f(2.1, 0.25), f(1.2, 0.3), f(0.5, 0.5)];
  p.moveTo(l.x, l.y); p.bezierCurveTo(...b1, ...b2, ...tip); p.bezierCurveTo(...b3, ...b4, l.x, l.y);
}
export function drawVine(c: C, L: Light, v: Vine, g: number) {
  c.strokeStyle = L.vine; c.fillStyle = L.vineLeaf; c.lineCap = c.lineJoin = 'round';
  if (g >= 1) {
    if (!v.full) { const f = { line: new Path2D(), thin: new Path2D(), leaf: new Path2D() }; trace(f.line, v.main, v.main.length); v.curls.forEach((q) => trace(f.thin, q.pts, q.pts.length)); v.leaves.forEach((l) => leafPath(f.leaf, l, 1)); v.full = f; }
    c.lineWidth = 2; c.stroke(v.full.line); c.lineWidth = 1.5; c.stroke(v.full.thin); c.fill(v.full.leaf); return;
  }
  c.lineWidth = 2; c.beginPath(); trace(c, v.main, Math.ceil(v.main.length * Math.min(1, g * 1.45))); c.stroke();
  c.lineWidth = 1.5; c.beginPath(); for (const q of v.curls) { const k = (g * 1.45 - q.at) / 0.42; if (k > 0) trace(c, q.pts, Math.ceil(q.pts.length * Math.min(1, k))); } c.stroke();
  c.beginPath(); for (const l of v.leaves) { const k = Math.min(1, (g * 1.45 - l.at) / 0.14); if (k > 0) leafPath(c, l, k); } c.fill();
}
