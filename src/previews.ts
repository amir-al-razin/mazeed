import type { Node, World } from './world/world';
import { el } from './said';
import { isRtl } from './lang';
import { clamp } from './util';

interface Box { x: number; y: number; w: number; h: number }
interface Up { n: Node; e: HTMLButtonElement; dx: number; dy: number; w: number; h: number; till: number; off: number; held: boolean }
export interface Rules {
  open(n: Node): void;
  /** Whether lines may show themselves now. */
  allowed(): boolean;
  /** Keep what is up, add nothing and let nothing go. */
  frozen(): boolean;
  /** What must stay clear: controls, the verse, a message. */
  blocked(): Box[];
  /** A few true words beneath the line, or none. */
  mark(n: Node): string;
}
const W_count = (w: World) => w.nodes.reduce((k, n) => k + (n.gone ? 0 : 1), 0);
const M = 12, GAP = 12, hit = (a: Box, b: Box, g = 0) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;

/** Lines that show themselves, a few at a time, each held up by its own flower or star. They come round in turn, so nobody's is left out. */
export class Previews {
  private ups: Up[] = []; private last = new Map<string, number>(); private nextAt = 0; private lookAt = 0; private first: string[] = [];
  constructor(private host: HTMLElement, private W: World, private r: Rules) {}
  get count() { return this.ups.filter((u) => !u.off).length; }
  shownAt(n: Node) { return this.last.get(n.id) ?? 0; }
  /** This one has just come: show it before the others. */
  soon(n: Node) { this.first.push(n.id); }
  /** With few lines, fewer at a time and longer pauses, so the same words do not keep knocking. */
  private few = 0;
  private limit() { const { w, h } = this.W, all = this.few = W_count(this.W), room = h < 480 ? 2 : w < 700 ? (h < 700 ? 2 : 3) : w < 1100 ? 4 : 5; return Math.min(room, all < 2 ? 1 : all < 5 ? 2 : all < 9 ? 3 : room); }
  /** They go one after another, and the last stays until the next is up, so the place never falls silent. */
  private restAt = 0;
  private mayRest(u: Up, now: number) { if (now < this.restAt || (this.few > 1 && this.count < 2 && now < u.till + 2500)) return false; this.restAt = now + 2600; return true; }
  private leave(u: Up, now: number) { if (u.off) return; u.off = now + 650; u.n.new = false; u.e.classList.remove('on'); u.e.tabIndex = -1; this.W.up.delete(u.n.id); this.last.set(u.n.id, now > u.till ? now : now - 5500); this.nextAt = Math.max(this.nextAt, now + 500); }
  /** Another place: nobody here has been seen yet. */
  forget() { this.clear(); this.last.clear(); this.nextAt = 0; }
  clear(now = performance.now()) { for (const u of this.ups) this.leave(u, now); this.nextAt = now + 700; }
  frame(now: number) {
    const W = this.W, ok = this.r.allowed(), still = this.r.frozen(); if (!ok) this.clear(now);
    this.ups = this.ups.filter((u) => { if (u.off && now > u.off) { u.e.remove(); return false; } return true; });
    if (!this.ups.length && (!ok || now < this.lookAt)) return;
    const boxes: Box[] = [], no = ok ? this.r.blocked() : [];
    for (const u of this.ups) {
      const s = W.screen(u.n), b = { x: s.x + u.dx, y: s.y + u.dy, w: u.w, h: u.h }; u.e.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`; if (u.off) continue;
      const kept = u.held || u.e.matches(':hover, :focus-visible');
      if (u.n.gone || !s.front || b.x < 4 || b.y < 4 || b.x + b.w > W.w - 4 || b.y + b.h > W.h || boxes.some((o) => hit(o, b, 5)) || no.some((o) => hit(o, b, 2)) || (now > u.till && !kept && !still && this.mayRest(u, now))) this.leave(u, now); else boxes.push(b);
    }
    if (!ok || still || now < this.nextAt || now < this.lookAt || W.moving) return; this.lookAt = now + 250;
    if (this.count >= this.limit()) {
      // Somebody's line has just come: the one that has been up longest makes room for it.
      const due = this.first.some((i) => { const n = W.get(i); if (!n || n.gone || n.g < 0.4 || this.ups.some((u) => u.n === n)) return false; const s = W.screen(n); return s.front && s.x > 14 && s.x < W.w - 14 && s.y > 90 && s.y < W.h - 60; }), u = due && this.ups.find((x) => !x.off && !x.held && !x.n.new && !x.e.matches(':hover, :focus-visible')); if (u) this.leave(u, now); return;
    }
    for (const u of this.ups) if (u.off) { const s = W.screen(u.n); boxes.push({ x: s.x + u.dx, y: s.y + u.dy, w: u.w, h: u.h }); }
    this.raise(now, boxes, no);
  }
  private raise(now: number, boxes: Box[], no: Box[]) {
    const W = this.W, up = new Set(this.ups.map((u) => u.n.id)), seen = W.nodes.filter((n) => !n.gone && n.g > (n.new ? 0.4 : 0.62) && !up.has(n.id) && now - this.shownAt(n) > (this.last.has(n.id) ? (this.few < 5 ? 6500 : 5000) : 0)).map((n) => ({ n, s: W.screen(n) })).filter(({ s }) => s.front && s.x > 14 && s.x < W.w - 14 && s.y > 90 && s.y < W.h - 60);
    if (!seen.length) return; const heads = W.nodes.filter((n) => !n.gone && W.stands(n)).map((n) => W.screen(n)).filter((s) => s.front);
    // Longest ago first, and a little chance.
    const order = seen.map((c) => ({ ...c, k: this.first.includes(c.n.id) ? -1e9 : this.shownAt(c.n) + Math.random() * 3000 })).sort((a, b) => a.k - b.k).slice(0, 16);
    let best: { n: Node; b: Box; tail: number; e: HTMLButtonElement; ax: number; ay: number; under: boolean } | null = null, bs = 1e9;
    order.forEach(({ n, s }, rank) => {
      if (bs < rank * 0.35) return; const e = this.make(n), w = e.offsetWidth, h = e.offsetHeight, g = W.reach(n) + 14, keep = 22; let mine: typeof best = null;
      for (const under of [false, true]) for (const f of [0.5, 0.3, 0.7, 0.16, 0.84]) {
        const b = { x: clamp(s.x - w * f, M, W.w - M - w), y: under ? s.y + g : s.y - g - h, w, h }, tail = s.x - b.x; if (tail < keep || tail > w - keep || b.y < 8 || b.y + h > W.h - 8) continue; if (boxes.some((o) => hit(o, b, GAP)) || no.some((o) => hit(o, b, 8))) continue;
        const covers = heads.filter((q) => q.x > b.x - 8 && q.x < b.x + w + 8 && q.y > b.y - 8 && q.y < b.y + h + 8).length, near = boxes.reduce((m, o) => Math.min(m, Math.hypot(o.x + o.w / 2 - b.x - w / 2, o.y + o.h / 2 - b.y - h / 2)), 400), sc = rank * 0.35 + covers * 1.3 + (400 - near) / 160 + Math.abs(f - 0.5) + (under ? (W.look === 'sky' ? 0.4 : 0.9) : 0);
        if (sc < bs) { bs = sc; mine = { n, b, tail, e, ax: s.x, ay: s.y, under }; }
      }
      if (mine) { best?.e.remove(); best = mine; } else e.remove();
    });
    const c = best as { n: Node; b: Box; tail: number; e: HTMLButtonElement; ax: number; ay: number; under: boolean } | null; if (!c) { this.lookAt = now + 700; return; }
    this.first = this.first.filter((i) => i !== c.n.id); c.e.style.setProperty('--tail', c.tail.toFixed(1) + 'px'); c.e.classList.toggle('below', c.under); c.e.style.transform = `translate(${c.b.x}px,${c.b.y}px)`; W.up.add(c.n.id);
    const u: Up = { n: c.n, e: c.e, dx: c.b.x - c.ax, dy: c.b.y - c.ay, w: c.b.w, h: c.b.h, till: now + (this.few < 5 ? 14000 : 9500) + Math.min(5000, c.n.text.length * 45), off: 0, held: false }; this.ups.push(u);
    c.e.onpointerdown = () => (u.held = true); c.e.onpointercancel = () => (u.held = false); c.e.onpointerleave = () => (u.held = false);
    c.e.onclick = () => { u.held = false; this.r.open(c.n); }; requestAnimationFrame(() => c.e.classList.add('on')); this.nextAt = now + (this.few < 5 ? 2600 : this.count < 2 ? 900 : 2100);
  }
  private make(n: Node) {
    const e = el('button', 'pv'), t = el('span', 'said', n.text), m = this.r.mark(n); e.type = 'button'; if (n.lang !== 'und') t.lang = n.lang; t.dir = isRtl(n.text) ? 'rtl' : 'ltr'; e.append(t); if (m) e.append(el('span', 'pv-m', m)); this.host.append(e);
    // As wide as its words, not as wide as it may be.
    const g = document.createRange(); g.selectNodeContents(t); const w = Math.max(...[...g.getClientRects()].map((q) => q.width), (e.lastElementChild as HTMLElement).className === 'pv-m' ? 74 : 0); e.style.width = Math.ceil(Math.max(64, w + 33)) + 'px'; return e;
  }
}
