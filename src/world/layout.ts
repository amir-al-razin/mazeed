import { rng } from '../util';
/** Garden and sky share one plan, so a person who knows one finds their way in the other. u runs across, v runs away (or up). */
export interface Spot { u: number; v: number }
const W = 24, H = 66;
export const apart = (a: Spot, b: Spot) => Math.hypot((a.u - b.u) * W, (a.v - b.v) * H);
const inside = (p: Spot) => Math.abs(p.u) <= 1 && p.v >= 0 && p.v <= 1;
export class Plan {
  used: Spot[] = []; private R = rng(41);
  near(p: Spot) { return this.used.reduce((m, o) => Math.min(m, apart(o, p)), 99); }
  /** A roomy place anywhere, or close to another one. */
  open(room = 9.5): Spot { let best: Spot = { u: 0, v: 0.4 }, bd = -1; for (let i = 0; i < 90; i++) { const p = { u: this.R() * 2 - 1, v: this.R() }, d = Math.min(room, this.near(p)); if (d > bd) { bd = d; best = p; } if (d >= room) break; } this.used.push(best); return best; }
  beside(a: Spot, min = 5.6): Spot {
    let best: Spot = { ...a }, bd = -1e9;
    for (let i = 0; i < 90; i++) { const t = this.R() * 6.283, r = 6.4 + this.R() * 3.6 + i * 0.04, p = { u: a.u + (Math.cos(t) * r) / W, v: a.v + (Math.sin(t) * r) / H }; if (!inside(p)) continue; const d = Math.min(min, this.near(p)) - r * 0.02 - Math.max(0, 1.5 - Math.abs(p.u - a.u) * 9.5) * 2.4; if (d > bd) { bd = d; best = p; } if (d > min - 0.25) break; }
    this.used.push(best); return best;
  }
  forget(p: Spot) { const i = this.used.findIndex((o) => o.u === p.u && o.v === p.v); if (i >= 0) this.used.splice(i, 1); }
}
/** Your own grow outward from one place, in the order you wrote them. */
export function spiral(i: number, n: number): Spot {
  const big = Math.min(1, n / 60), step = Math.min(7.6, 30.5 / Math.sqrt(Math.max(1, n))), R = rng(i * 7919 + 13), loose = big * 0.75, r = step * (Math.sqrt(i + (i ? 0.6 : 0)) + (R() - 0.5) * loose), a = i * 2.39996 + 0.7 + ((R() - 0.5) * loose) / Math.sqrt(i + 1) * 2;
  return { u: Math.max(-1, Math.min(1, (Math.cos(a) * r * 0.76) / W)), v: Math.max(0, Math.min(1, 0.42 + 0.06 * big + (Math.sin(a) * r) / H)) };
}
