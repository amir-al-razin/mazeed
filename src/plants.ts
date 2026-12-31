import type { Light } from './light';
import { rng, phase, clamp, lerp, type Rng } from './util';

type C = CanvasRenderingContext2D;
export const SPECIES = [
  'tulip', 'carnation', 'iris', 'poppy', 'narcissus', 'rose', 'crocus', 'palmette',
  'hyacinth', 'fritillary', 'almond', 'pomegranate', 'cypress',
] as const;
export type Species = (typeof SPECIES)[number];

/** Opaque pigments: [body, shade, highlight]. */
type Pigment = [string, string, string];
const P: Record<string, Pigment> = {
  vermilion: ['#d4462b', '#9c2a1d', '#f08a63'],
  madder: ['#a82c3a', '#741a2b', '#d9707a'],
  rose: ['#e8909a', '#c05a6e', '#f9c9c9'],
  white: ['#faf3e6', '#cfc0a6', '#ffffff'],
  saffron: ['#efae33', '#bd7317', '#fbd984'],
  lapis: ['#33549f', '#203770', '#7f9cd6'],
  turquoise: ['#3aa3a6', '#1f737c', '#93d3cb'],
  plum: ['#7a3558', '#4f1d3a', '#b87498'],
  lilac: ['#a48cc4', '#735a99', '#d5c6e6'],
  coral: ['#ec7a52', '#bb4a30', '#fbb794'],
};
const COLOURS: Record<Species, string[]> = {
  tulip: ['vermilion', 'madder', 'saffron', 'white', 'coral'],
  carnation: ['vermilion', 'rose', 'madder', 'white'],
  iris: ['lapis', 'lilac', 'turquoise', 'plum'],
  poppy: ['vermilion', 'coral', 'rose', 'white'],
  narcissus: ['white', 'saffron', 'white'],
  rose: ['rose', 'madder', 'white', 'coral'],
  crocus: ['lilac', 'saffron', 'lapis', 'white'],
  palmette: ['madder', 'lapis', 'coral', 'turquoise'],
  hyacinth: ['lapis', 'rose', 'white', 'plum'],
  fritillary: ['coral', 'saffron', 'vermilion'],
  almond: ['white', 'rose'],
  pomegranate: ['vermilion', 'madder'],
  cypress: ['rose', 'white'],
};
export const colourCount = (s: Species) => COLOURS[s].length;
export const accentOf = (s: Species, hue: number) => P[COLOURS[s][hue % COLOURS[s].length]][0];

export interface PlantLook { species: Species; hue: number; seed: number; extra: number }

/** Draw area each species needs, in garden units around its base. */
export function bounds(s: Species) {
  if (s === 'cypress') return { w: 92, h: 214 };
  if (s === 'almond') return { w: 190, h: 186 };
  if (s === 'pomegranate') return { w: 160, h: 154 };
  if (s === 'crocus') return { w: 150, h: 80 };
  return { w: 190, h: 160 };
}
/** Rough visible height, for placing words near the bloom. */
export const reach = (s: Species) =>
  ({ cypress: 178, almond: 146, pomegranate: 116, crocus: 44, tulip: 92, carnation: 98, iris: 100, poppy: 96,
     narcissus: 82, rose: 90, palmette: 104, hyacinth: 88, fritillary: 112 })[s];

// ---------- brush helpers ----------
function ink(c: C, L: Light, w = 0.8, a = 0.85) {
  c.strokeStyle = L.line; c.globalAlpha = a; c.lineWidth = w; c.stroke(); c.globalAlpha = 1;
}
function leaf(c: C, L: Light, x: number, y: number, ang: number, len: number, wid: number, bend: number, g: number) {
  if (g <= 0.02) return;
  c.save();
  c.translate(x, y); c.rotate(ang); c.scale(lerp(0.4, 1, g), g);
  const tx = bend * len, ty = -len * (1 - Math.abs(bend) * 0.25);
  const L1 = () => c.bezierCurveTo(-wid, -len * 0.3, tx * 0.3 - wid * 0.9, ty * 0.72, tx, ty);
  const R1 = () => c.bezierCurveTo(tx * 0.45 + wid * 0.7, ty * 0.66, wid, -len * 0.26, 0, 0);
  c.beginPath(); c.moveTo(0, 0); L1(); R1(); c.closePath();
  c.fillStyle = L.leaf; c.fill();
  c.save(); c.clip();
  c.beginPath(); c.moveTo(0, 0);
  c.quadraticCurveTo(tx * 0.25, ty * 0.6, tx, ty); c.lineTo(tx + wid * 2, ty); c.lineTo(wid * 2.4, 0); c.closePath();
  c.fillStyle = L.leafDark; c.fill(); c.restore();
  c.beginPath(); c.moveTo(0, -len * 0.06); c.quadraticCurveTo(tx * 0.25, ty * 0.6, tx * 0.94, ty * 0.94);
  c.strokeStyle = L.leafHi; c.lineWidth = 0.9; c.stroke();
  c.beginPath(); c.moveTo(0, 0); L1(); R1(); ink(c, L, 0.7, 0.55);
  c.restore();
}
interface Stem { x0: number; y0: number; cx: number; cy: number; x1: number; y1: number }
const at = (s: Stem, t: number) => {
  const u = 1 - t;
  return {
    x: u * u * s.x0 + 2 * u * t * s.cx + t * t * s.x1,
    y: u * u * s.y0 + 2 * u * t * s.cy + t * t * s.y1,
    a: Math.atan2(u * (s.cx - s.x0) + t * (s.x1 - s.cx), -(u * (s.cy - s.y0) + t * (s.y1 - s.cy))),
  };
};
function stem(c: C, col: string, s: Stem, g: number, w0: number, w1: number, edge?: string) {
  if (g <= 0) return;
  const n = 14, A: [number, number][] = [], B: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * g, p = at(s, t), w = lerp(w0, w1, t) / 2;
    A.push([p.x - Math.cos(p.a) * w, p.y - Math.sin(p.a) * w]);
    B.push([p.x + Math.cos(p.a) * w, p.y + Math.sin(p.a) * w]);
  }
  c.beginPath(); A.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  B.reverse().forEach(([x, y]) => c.lineTo(x, y)); c.closePath();
  c.fillStyle = col; c.fill();
  if (edge) { c.beginPath(); A.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = edge; c.lineWidth = 0.8; c.stroke(); }
}
type Tip = 'round' | 'point' | 'notch' | 'frill';
function petal(c: C, L: Light, pg: Pigment, ang: number, len: number, wid: number, tip: Tip, shade = true) {
  c.save(); c.rotate(ang);
  const path = () => {
    c.beginPath(); c.moveTo(0, 0);
    if (tip === 'point') {
      c.bezierCurveTo(-wid * 1.15, -len * 0.3, -wid * 0.75, -len * 0.78, 0, -len);
      c.bezierCurveTo(wid * 0.75, -len * 0.78, wid * 1.15, -len * 0.3, 0, 0);
    } else if (tip === 'round') {
      c.bezierCurveTo(-wid * 1.1, -len * 0.35, -wid * 1.15, -len, 0, -len);
      c.bezierCurveTo(wid * 1.15, -len, wid * 1.1, -len * 0.35, 0, 0);
    } else if (tip === 'notch') {
      c.bezierCurveTo(-wid, -len * 0.4, -wid * 1.2, -len * 1.02, -wid * 0.25, -len);
      c.quadraticCurveTo(-wid * 0.05, -len * 0.96, 0, -len * 0.87);
      c.quadraticCurveTo(wid * 0.05, -len * 0.96, wid * 0.25, -len);
      c.bezierCurveTo(wid * 1.2, -len * 1.02, wid, -len * 0.4, 0, 0);
    } else {
      c.lineTo(-wid, -len * 0.86);
      const k = 5;
      for (let i = 0; i < k; i++) {
        const x = lerp(-wid, wid, (i + 0.5) / k), nx = lerp(-wid, wid, (i + 1) / k);
        const arch = (v: number) => -len * (0.86 + 0.1 * (1 - (v / wid) ** 2));
        c.lineTo(x, arch(x) - len * 0.09); c.lineTo(nx, arch(nx));
      }
      c.closePath();
    }
  };
  path(); c.fillStyle = pg[0]; c.fill();
  if (shade) {
    c.save(); c.clip();
    c.beginPath(); c.ellipse(0, 0, wid * 0.75, len * 0.42, 0, 0, 7); c.fillStyle = pg[1]; c.globalAlpha = 0.55; c.fill();
    c.globalAlpha = 0.8; c.strokeStyle = pg[1]; c.lineWidth = 0.55;
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(i * wid * 0.3, -len * 0.45, i * wid * 0.32, -len * (0.8 - Math.abs(i) * 0.08)); c.stroke(); }
    c.globalAlpha = 0.9; c.strokeStyle = pg[2]; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(-wid * 0.62, -len * 0.42); c.quadraticCurveTo(-wid * 0.7, -len * 0.75, -wid * 0.28, -len * 0.9); c.stroke();
    c.restore();
  }
  path(); ink(c, L, 0.75);
  c.restore();
}
function dot(c: C, x: number, y: number, r: number, col: string) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = col; c.fill(); }
function calyx(c: C, L: Light, w: number, h: number) {
  c.beginPath(); c.moveTo(0, 2); c.bezierCurveTo(-w, 1, -w, -h * 0.6, -w * 0.9, -h); c.lineTo(-w * 0.35, -h * 0.72);
  c.lineTo(0, -h * 1.08); c.lineTo(w * 0.35, -h * 0.72); c.lineTo(w * 0.9, -h); c.bezierCurveTo(w, -h * 0.6, w, 1, 0, 2); c.closePath();
  c.fillStyle = L.leaf; c.fill(); ink(c, L, 0.7, 0.7);
}

// ---------- blooms, all drawn pointing up from the origin ----------
type Bloom = (c: C, L: Light, pg: Pigment, r: number, o: number, R: Rng) => void;

const tulip: Bloom = (c, L, pg, r, o) => {
  const s = lerp(0.12, 0.44, o);
  petal(c, L, [pg[1], pg[1], pg[0]], -s * 0.55, r * 1.75, r * 0.42, 'point');
  petal(c, L, [pg[1], pg[1], pg[0]], s * 0.55, r * 1.75, r * 0.42, 'point');
  for (const d of [-1, 1]) {           // long lips that curl away at the tip
    c.save(); c.scale(d, 1);
    const tipX = r * lerp(0.35, 1.12, o), tipY = -r * lerp(1.9, 1.72, o);
    const path = () => {
      c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(r * 0.95, -r * 0.05, r * 0.78, -r * 1.05, tipX, tipY);
      c.bezierCurveTo(r * 0.42, -r * 1.42, r * 0.05, -r * 1.05, 0, 0); c.closePath();
    };
    path(); c.fillStyle = pg[0]; c.fill();
    c.beginPath(); c.moveTo(r * 0.12, -r * 0.2); c.bezierCurveTo(r * 0.62, -r * 0.4, r * 0.55, -r * 1.1, tipX * 0.92, tipY * 0.95);
    c.strokeStyle = pg[2]; c.lineWidth = 1.2; c.stroke();
    path(); ink(c, L); c.restore();
  }
  petal(c, L, pg, 0, r * 1.62, r * 0.5, 'point');
};
const carnation: Bloom = (c, L, pg, r, o) => {
  const spread = lerp(0.35, 1.22, o);
  c.translate(0, -r * 0.45);
  for (const [n, len, k] of [[7, 1.42, 1], [6, 1.12, 0.84], [4, 0.8, 0.6]] as const)
    for (let i = 0; i < n; i++)
      petal(c, L, k === 0.84 ? [pg[2], pg[1], pg[0]] : pg, lerp(-spread, spread, i / (n - 1)) * k, r * len, r * 0.31, 'frill', k !== 0.84);
  c.translate(0, r * 0.45);
  calyx(c, L, r * 0.3, r * 0.72);
};
const iris: Bloom = (c, L, pg, r, o) => {
  c.translate(0, -r * 0.35);
  const light: Pigment = [pg[2], pg[0], '#fff'];
  petal(c, L, light, -0.42 * o, r * 1.4, r * 0.4, 'round');
  petal(c, L, light, 0.42 * o, r * 1.4, r * 0.4, 'round');
  petal(c, L, light, 0, r * 1.5, r * 0.42, 'round');
  const fall = lerp(0.9, 2.15, o);
  for (const a of [-fall, fall]) {
    petal(c, L, pg, a, r * 1.32, r * 0.5, 'round');
    c.save(); c.rotate(a); c.beginPath(); c.moveTo(0, -r * 0.1); c.lineTo(0, -r * 0.72); c.strokeStyle = P.saffron[0]; c.lineWidth = 2.2; c.lineCap = 'round'; c.stroke(); c.restore();
  }
  c.save(); c.scale(1, lerp(0.4, 1, o)); petal(c, L, pg, Math.PI, r * 0.98, r * 0.5, 'round');
  c.beginPath(); c.moveTo(0, r * 0.08); c.lineTo(0, r * 0.55); c.strokeStyle = P.saffron[0]; c.lineWidth = 2.4; c.lineCap = 'round'; c.stroke(); c.restore();
};
function face(c: C, L: Light, pg: Pigment, n: number, r: number, w: number, tip: Tip, o: number, turn = 0) {
  for (let i = 0; i < n; i++) petal(c, L, pg, turn + (i / n) * Math.PI * 2, r * lerp(0.55, 1, o), r * w * lerp(0.6, 1, o), tip);
}
const poppy: Bloom = (c, L, pg, r, o, R) => {
  c.translate(0, -r * 0.5); c.scale(1, 0.86); const t = R();
  face(c, L, pg, 3, r * 1.12, 0.72, 'round', o, t); face(c, L, pg, 3, r * 1.02, 0.7, 'notch', o, t + Math.PI / 3);
  for (let i = 0; i < 6; i++) { c.save(); c.rotate(t + (i * Math.PI) / 3); c.beginPath(); c.ellipse(0, -r * 0.34, r * 0.11, r * 0.2, 0, 0, 7); c.fillStyle = L.line; c.fill(); c.restore(); }
  dot(c, 0, 0, r * 0.2, L.leafHi); c.beginPath(); c.arc(0, 0, r * 0.2, 0, 7); ink(c, L);
  for (let i = 0; i < 12; i++) dot(c, Math.cos(i * 0.5236) * r * 0.31, Math.sin(i * 0.5236) * r * 0.31, 1.05, P.saffron[2]);
};
const narcissus: Bloom = (c, L, pg, r, o, R) => {
  c.translate(0, -r * 0.4); c.scale(1, 0.92); const t = R();
  face(c, L, pg, 3, r * 1.05, 0.4, 'point', o, t); face(c, L, pg, 3, r * 1.05, 0.4, 'point', o, t + Math.PI / 3);
  const cup = pg === P.saffron ? P.vermilion : P.saffron;
  c.beginPath(); for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI * 2, q = r * (i % 2 ? 0.34 : 0.4) * lerp(0.6, 1, o); c.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
  c.fillStyle = cup[0]; c.fill(); ink(c, L, 0.7); dot(c, 0, 0, r * 0.17, cup[1]); dot(c, 0, 0, r * 0.07, cup[2]);
};
const rose: Bloom = (c, L, pg, r, o, R) => {
  c.translate(0, -r * 0.55); const t = R() * 2;
  for (let i = 0; i < 5; i++) leaf(c, L, 0, 0, t + 0.6 + i * 1.257, r * 1.24, r * 0.17, 0, o);
  face(c, L, pg, 7, r * 1.08, 0.5, 'notch', o, t);
  face(c, L, [pg[0], pg[1], pg[2]], 6, r * 0.8, 0.44, 'notch', o, t + 0.4);
  face(c, L, [pg[2], pg[1], '#fff'], 5, r * 0.55, 0.36, 'round', o, t + 0.9);
  face(c, L, pg, 4, r * 0.32, 0.26, 'round', o, t + 0.2);
  dot(c, 0, 0, r * 0.09, P.saffron[0]);
};
const crocus: Bloom = (c, L, pg, r, o) => {
  const s = lerp(0.08, 0.5, o), back: Pigment = [pg[1], pg[1], pg[0]];
  petal(c, L, back, -s, r * 1.7, r * 0.42, 'point'); petal(c, L, back, s, r * 1.7, r * 0.42, 'point');
  for (const a of [-0.1, 0, 0.1]) { c.save(); c.rotate(a * 1.6); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -r * 1.35); c.strokeStyle = P.vermilion[0]; c.lineWidth = 1.5; c.stroke(); c.restore(); }
  petal(c, L, pg, -s * 0.52, r * 1.45, r * 0.42, 'point'); petal(c, L, pg, s * 0.52, r * 1.45, r * 0.42, 'point');
};
const palmette: Bloom = (c, L, pg, r, o) => {
  const sp = lerp(0.5, 1.45, o), inner: Pigment = [pg[2], pg[0], '#fff'];
  c.translate(0, -r * 0.25);
  for (let i = 0; i < 9; i++) { const k = i / 8, a = lerp(-sp, sp, k); petal(c, L, pg, a, r * (1.6 - Math.abs(k - 0.5) * 0.95), r * 0.26, 'point', false); }
  for (let i = 0; i < 7; i++) { const k = i / 6; petal(c, L, inner, lerp(-sp, sp, k) * 0.84, r * (1.14 - Math.abs(k - 0.5) * 0.5), r * 0.2, 'round', false); }
  petal(c, L, P.saffron, 0, r * 0.86, r * 0.36, 'point');
  for (let i = 0; i < 3; i++) dot(c, 0, -r * (0.26 + i * 0.16), 1.5, pg[1]);
  for (const d of [-1, 1]) leaf(c, L, 0, 0, d * 1.75, r * 0.95, r * 0.2, -d * 0.35, o);
  dot(c, 0, 0, r * 0.15, L.leafDark);
};
const hyacinth: Bloom = (c, L, pg, r, o, R) => {
  const rows = 10;
  for (let i = 0; i < rows; i++) for (const d of i % 2 ? [-1, 1] : [-1, 0, 1]) {
    const k = i / rows, y = r * 0.1 - k * r * 2.6, jit = R(), oo = clamp(o * 1.7 - k * 0.7);
    c.save(); c.translate(d * r * 0.46 * (1 - k * 0.55), y); c.rotate(d * (1.25 - k * 0.5) + (jit - 0.5) * 0.3); c.scale(lerp(0.4, 1, oo), lerp(0.4, 1, oo));
    const q = r * 0.62 * (1 - k * 0.38);
    petal(c, L, pg, -0.55, q, q * 0.28, 'point', false); petal(c, L, pg, 0.55, q, q * 0.28, 'point', false); petal(c, L, [pg[2], pg[0], '#fff'], 0, q, q * 0.3, 'point', false);
    c.restore();
  }
};
const fritillary: Bloom = (c, L, pg, r, o, R) => {
  for (let i = 0; i < 7; i++) leaf(c, L, 0, 0, lerp(-1.1, 1.1, i / 6) + (R() - 0.5) * 0.15, r * 1.75, r * 0.2, lerp(-0.25, 0.25, i / 6), o);
  for (const d of [-1, 1, -0.5, 0.5, 0]) {
    c.save(); c.translate(d * r * 1.02, -r * 0.05 + Math.abs(d) * r * 0.3);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-d * r * 0.4, -r * 0.5, -d * r * 1.02, -Math.abs(d) * r * 0.3); c.strokeStyle = L.stem; c.lineWidth = 1.5; c.stroke();
    c.rotate(Math.PI - d * 0.3); c.scale(lerp(0.35, 1, o), lerp(0.35, 1, o));
    petal(c, L, [pg[1], pg[1], pg[0]], -0.42, r * 1.02, r * 0.3, 'point'); petal(c, L, [pg[1], pg[1], pg[0]], 0.42, r * 1.02, r * 0.3, 'point'); petal(c, L, pg, 0, r * 1.05, r * 0.42, 'point');
    c.beginPath(); c.moveTo(0, -r); c.lineTo(0, -r * 1.25); c.strokeStyle = P.saffron[0]; c.lineWidth = 1.6; c.stroke();
    c.restore();
  }
};
const blossom: Bloom = (c, L, pg, r, o, R) => {
  const t = R() * 3; face(c, L, pg, 5, r, 0.46, 'notch', o, t);
  for (let i = 0; i < 5; i++) { const a = t + 0.63 + i * 1.257; dot(c, Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, 0.8, P.madder[0]); }
  dot(c, 0, 0, r * 0.15, P.saffron[0]);
};

// ---------- habits ----------
interface Herb { bloom: Bloom; n: [number, number]; h: [number, number]; r: [number, number]; fan: number; leaves: 'blade' | 'lance' | 'tuft'; basal: [number, number]; per: number; w: number }
const HERBS: Partial<Record<Species, Herb>> = {
  tulip: { bloom: tulip, n: [2, 4], h: [54, 78], r: [12, 15], fan: 17, leaves: 'blade', basal: [3, 4], per: 0, w: 2.6 },
  carnation: { bloom: carnation, n: [3, 5], h: [52, 82], r: [11, 14], fan: 17, leaves: 'tuft', basal: [5, 7], per: 2, w: 2 },
  iris: { bloom: iris, n: [2, 3], h: [60, 84], r: [13, 16], fan: 19, leaves: 'blade', basal: [4, 6], per: 0, w: 2.8 },
  poppy: { bloom: poppy, n: [3, 4], h: [54, 88], r: [13, 18], fan: 21, leaves: 'lance', basal: [4, 5], per: 1, w: 1.8 },
  narcissus: { bloom: narcissus, n: [3, 5], h: [46, 72], r: [12, 15], fan: 15, leaves: 'tuft', basal: [6, 8], per: 0, w: 2 },
  rose: { bloom: rose, n: [2, 4], h: [46, 74], r: [13, 17], fan: 21, leaves: 'lance', basal: [2, 3], per: 4, w: 2.4 },
  crocus: { bloom: crocus, n: [4, 6], h: [14, 26], r: [10, 13], fan: 12, leaves: 'tuft', basal: [7, 9], per: 0, w: 2.4 },
  palmette: { bloom: palmette, n: [1, 3], h: [58, 80], r: [16, 20], fan: 24, leaves: 'lance', basal: [3, 4], per: 3, w: 2.4 },
  hyacinth: { bloom: hyacinth, n: [2, 3], h: [34, 50], r: [16, 19], fan: 15, leaves: 'blade', basal: [5, 6], per: 0, w: 3.2 },
  fritillary: { bloom: fritillary, n: [1, 2], h: [76, 92], r: [14, 17], fan: 24, leaves: 'lance', basal: [4, 6], per: 4, w: 3.2 },
};
const ri = (R: Rng, [a, b]: [number, number]) => a + Math.floor(R() * (b - a + 1));
const rf = (R: Rng, [a, b]: [number, number]) => lerp(a, b, R());

function herb(c: C, L: Light, H: Herb, pg: Pigment, look: PlantLook, g: number, gx: number) {
  const R = rng(look.seed), n = ri(R, H.n), nb = ri(R, H.basal), tilt = (R() - 0.5) * 8;
  const leafSeed = R() * 1e9;
  const basal = (back: boolean) => {
    const S = rng(leafSeed);
    for (let i = 0; i < nb; i++) {
      const j = S(), j2 = S(), side = nb === 1 ? 0 : (i / (nb - 1)) * 2 - 1;
      if ((i % 2 === 0) !== back) continue;
      const gg = phase(g, 0.12 + 0.1 * j, 0.6 + 0.1 * j), base = lerp(H.h[0], H.h[1], j2);
      if (H.leaves === 'blade') leaf(c, L, side * 4, 0, side * 0.62 + (j - 0.5) * 0.2, base * 0.86, 5.2, side * 0.34, gg);
      else if (H.leaves === 'tuft') leaf(c, L, side * 5, 0, side * 0.8 + (j - 0.5) * 0.2, Math.max(26, base * 0.55), 2.6, side * 0.42, gg);
      else leaf(c, L, side * 3, 0, side * 1.12 + (j - 0.5) * 0.25, base * 0.46, 6.2, side * 0.3, gg);
    }
  };
  basal(true);
  const total = n + look.extra;
  const heads: { p: ReturnType<typeof at>; r: number; o: number; s: number }[] = [];
  for (let i = 0; i < total; i++) {
    const S = rng(look.seed + 977 * (i + 1)), isX = i >= n;
    const k = isX ? (i % 2 ? 1 : -1) * (0.35 + 0.65 * S()) * ((n + 1) / 2) : i - (n - 1) / 2;
    const h = rf(S, H.h) * (isX ? 0.74 : 1 - Math.abs(k) * 0.1), x1 = k * H.fan * (0.85 + S() * 0.3) + tilt;
    const st: Stem = { x0: k * 2.4, y0: 0, cx: k * H.fan * 0.12 + (S() - 0.5) * 9, cy: -h * 0.62, x1, y1: -h };
    const r = rf(S, H.r) * (isX ? 0.86 : 1), d = S() * 0.12;
    const live = i === total - 1 && isX ? gx : 1;
    const gg = phase(g, 0.02 + d, 0.6 + d) * phase(live, 0, 0.6);
    stem(c, L.stem, st, gg, H.w, H.w * 0.62, L.leafHi);
    for (let q = 0; q < H.per; q++) {
      const t = 0.24 + (q / Math.max(1, H.per)) * 0.52, p = at(st, t), side = (q + i) % 2 ? 1 : -1, len = 15 + S() * 9;
      leaf(c, L, p.x, p.y, p.a + side * (0.85 + S() * 0.3), len, H.leaves === 'tuft' ? 2 : 4.6, side * 0.25, phase(g, 0.28 + t * 0.3, 0.6 + t * 0.35) * phase(live, 0.3, 0.8));
    }
    const p = at(st, Math.max(0.001, gg));
    heads.push({ p, r, o: phase(g, 0.56 + d, 0.86 + d) * phase(live, 0.5, 1), s: S() * 1e9 });
  }
  basal(false);
  heads.sort((a, b) => a.p.y - b.p.y);
  for (const h of heads) {
    if (g < 0.2) continue;
    const bud = phase(g, 0.2, 0.55);
    c.save(); c.translate(h.p.x, h.p.y); c.rotate(h.p.a * (look.species === 'hyacinth' ? 0.45 : 0.8));
    const s = lerp(0.18 * bud, 1, h.o); c.scale(s, s);
    if (h.o < 0.06) { leaf(c, L, 0, 2, 0, h.r * 1.5, h.r * 0.5, 0, 1); }
    else H.bloom(c, L, pg, h.r, h.o, rng(h.s));
    c.restore();
  }
}

interface Branch { s: Stem; w0: number; w1: number; d: number; t0: number }
function branches(R: Rng, h: number, depth: number, spread: number): Branch[] {
  const out: Branch[] = [];
  const grow = (x: number, y: number, a: number, len: number, w: number, d: number) => {
    const bend = (R() - 0.5) * 0.9, x1 = x + Math.sin(a) * len, y1 = y - Math.cos(a) * len;
    const s: Stem = { x0: x, y0: y, cx: x + Math.sin(a + bend) * len * 0.55, cy: y - Math.cos(a + bend) * len * 0.55, x1, y1 };
    out.push({ s, w0: w, w1: w * 0.62, d, t0: d * 0.13 });
    if (d >= depth) return;
    const k = d === 0 ? 3 : 2;
    for (let i = 0; i < k; i++) {
      const p = at(s, d === 0 ? 0.62 + 0.38 * (i / (k - 1)) : i ? 1 : 0.6 + R() * 0.2);
      grow(p.x, p.y, a * 0.72 + (i - (k - 1) / 2) * spread + (R() - 0.5) * 0.4, len * (0.62 + R() * 0.16), w * 0.58, d + 1);
    }
  };
  grow(0, 0, (R() - 0.5) * 0.3, h, h * 0.13, 0);
  return out;
}
function tree(c: C, L: Light, pg: Pigment, look: PlantLook, g: number, gx: number) {
  const pom = look.species === 'pomegranate', R = rng(look.seed);
  const bs = branches(R, pom ? 36 : 52, 3, pom ? 0.95 : 0.82), S = rng(look.seed ^ 0x5bd1);
  for (const b of bs) stem(c, L.bark, b.s, phase(g, b.t0, b.t0 + 0.34), b.w0, b.w1, L.barkHi);
  const twigs = bs.filter((b) => b.d >= 2);
  for (const b of twigs) for (let i = 0; i < (pom ? 5 : 3); i++) {
    const t = S(), p = at(b.s, t), sd = S() > 0.5 ? 1 : -1, l = (pom ? 12 : 9) + S() * 6, d = S() * 0.15;
    leaf(c, L, p.x, p.y, p.a + sd * (0.7 + S() * 0.5), l, pom ? 3.2 : 2.6, sd * 0.2, phase(g, 0.4 + d, 0.72 + d));
  }
  const base = pom ? 7 : 26, total = base + look.extra * (pom ? 2 : 6);
  for (let i = 0; i < total; i++) {
    const b = twigs[Math.floor(S() * twigs.length)], p = at(b.s, 0.25 + S() * 0.75), d = S() * 0.16, s = S(), t = S();
    const live = i >= base + (look.extra - 1) * (pom ? 2 : 6) && look.extra ? gx : 1;
    const o = phase(g, 0.62 + d, 0.84 + d) * phase(live, 0.1, 1); if (o <= 0.02) continue;
    c.save(); c.translate(p.x + (s - 0.5) * 6, p.y + (t - 0.5) * 6); c.scale(o, o);
    if (!pom) blossom(c, L, pg, 6.4 + s * 2.4, o, rng(s * 1e9));
    else if (i % 5 < 3) fruit(c, L, pg, 8.5 + s * 2.6); else { c.rotate((t - 0.5) * 2); carnation(c, L, P.vermilion, 6.5, o, S); }
    c.restore();
  }
}
function fruit(c: C, L: Light, pg: Pigment, r: number) {
  c.translate(0, r * 0.7);
  c.beginPath(); c.moveTo(-r * 0.3, r * 0.85); c.lineTo(-r * 0.42, r * 1.5); c.lineTo(-r * 0.12, r * 1.2); c.lineTo(0, r * 1.55); c.lineTo(r * 0.12, r * 1.2); c.lineTo(r * 0.42, r * 1.5); c.lineTo(r * 0.3, r * 0.85); c.closePath();
  c.fillStyle = pg[1]; c.fill(); ink(c, L, 0.7);
  dot(c, 0, 0, r, pg[0]); c.save(); c.clip(); dot(c, r * 0.5, r * 0.35, r * 0.95, pg[1]); c.beginPath(); c.arc(-r * 0.1, -r * 0.05, r * 0.72, 2.7, 4.3); c.strokeStyle = pg[2]; c.lineWidth = 1.8; c.stroke(); c.restore();
  c.beginPath(); c.arc(0, 0, r, 0, 7); ink(c, L);
}
/** The old pairing: an evergreen cypress with a blossoming branch wound round it. */
function cypress(c: C, L: Light, pg: Pigment, look: PlantLook, g: number, gx: number) {
  const R = rng(look.seed), h = lerp(136, 172, R()), w = lerp(17, 22, R()), lean = (R() - 0.5) * 10, k = phase(g, 0.05, 0.68);
  stem(c, L.bark, { x0: 0, y0: 0, cx: 0, cy: -8, x1: 0, y1: -18 }, phase(g, 0, 0.2), 6, 5, L.barkHi);
  c.save(); c.translate(0, -12); c.scale(lerp(0.3, 1, k), k);
  const path = () => { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-w * 1.5, -h * 0.1, -w * 0.95, -h * 0.62, lean, -h); c.bezierCurveTo(w * 0.95, -h * 0.62, w * 1.5, -h * 0.1, 0, 0); c.closePath(); };
  path(); c.fillStyle = L.leafDark; c.fill(); c.save(); c.clip();
  const S = rng(look.seed + 5);
  for (let y = 0; y > -h; y -= 7) for (let x = -w * 1.2; x <= w * 1.2; x += 7.5) {
    const q = S(), xx = x + (((y / 7) | 0) % 2 ? 3.7 : 0) + lean * (-y / h);
    c.beginPath(); c.moveTo(xx, y); c.quadraticCurveTo(xx - 3.4, y - 6, xx, y - 11); c.quadraticCurveTo(xx + 3.4, y - 6, xx, y);
    c.fillStyle = q > 0.72 ? L.leafHi : L.leaf; c.globalAlpha = q > 0.72 ? 0.6 : 0.95; c.fill(); c.globalAlpha = 1;
  }
  c.restore(); path(); ink(c, L, 0.9); c.restore();
  const N = 60, wind = (t: number) => { const y = -14 - t * h * 0.86, half = w * 1.06 * Math.sin(Math.PI * Math.pow(1 - t * 0.93, 0.8)) + 3; return { x: Math.sin(t * 12.5 + look.seed) * half + lean * t, y }; };
  const gv = phase(g, 0.4, 0.86);
  c.beginPath(); for (let i = 0; i <= N * gv; i++) { const p = wind(i / N); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); }
  c.strokeStyle = L.barkHi; c.lineWidth = 1.7; c.stroke();
  const total = 11 + look.extra * 3;
  for (let i = 0; i < total; i++) {
    const t = i < 11 ? (i + 0.6) / 11.6 : S(), p = wind(t), j = S(), live = look.extra && i >= total - 3 ? gx : 1;
    const o = phase(g, 0.5 + t * 0.34, 0.7 + t * 0.3) * live; if (o <= 0.02) continue;
    leaf(c, L, p.x, p.y, (j - 0.5) * 5, 9, 2.6, 0.2, o);
    c.save(); c.translate(p.x, p.y); c.scale(o, o); blossom(c, L, pg, 6 + j * 1.8, o, rng(j * 1e9)); c.restore();
  }
}

export function drawPlant(c: C, L: Light, look: PlantLook, g: number, gx = 1) {
  if (g <= 0) return;
  const names = COLOURS[look.species], pg = P[names[look.hue % names.length]], H = HERBS[look.species];
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (H) herb(c, L, H, pg, look, g, gx);
  else if (look.species === 'cypress') cypress(c, L, pg, look, g, gx);
  else tree(c, L, pg, look, g, gx);
}
