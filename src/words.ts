import type { Plant, Scene } from './scene';
import { langOf, VIEWER, isRtl } from './lang';
import { reach } from './plants';
import { clamp } from './util';

type Pt = { x: number; y: number };
/** Text is enclosed by a line that follows its shape, like the clouds that hold writing in illuminated pages. */
export function contour(rows: { l: number; r: number; t: number; b: number }[], rad: number): string {
  rows = rows.map((r) => ({ ...r }));
  for (let pass = 0; pass < rows.length + 1; pass++) for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (Math.abs(a.r - b.r) < rad * 1.9) a.r = b.r = Math.max(a.r, b.r);
    if (Math.abs(a.l - b.l) < rad * 1.9) a.l = b.l = Math.min(a.l, b.l);
  }
  const p: Pt[] = [];
  rows.forEach((r) => p.push({ x: r.r, y: r.t }, { x: r.r, y: r.b }));
  [...rows].reverse().forEach((r) => p.push({ x: r.l, y: r.b }, { x: r.l, y: r.t }));
  const q = p.filter((a, i) => { const b = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length]; return !((a.x === b.x && a.x === c.x) || (a.y === b.y && a.y === c.y) || (a.x === b.x && a.y === b.y)); });
  let d = '';
  q.forEach((a, i) => {
    const b = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length], l1 = Math.hypot(a.x - b.x, a.y - b.y), l2 = Math.hypot(a.x - c.x, a.y - c.y), r = Math.min(rad, l1 / 2, l2 / 2);
    const s = { x: a.x + ((b.x - a.x) / l1) * r, y: a.y + ((b.y - a.y) / l1) * r }, e = { x: a.x + ((c.x - a.x) / l2) * r, y: a.y + ((c.y - a.y) / l2) * r };
    d += `${i ? 'L' : 'M'}${s.x.toFixed(1)} ${s.y.toFixed(1)}Q${a.x.toFixed(1)} ${a.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
  });
  return d + 'Z';
}

const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = '', text = '') => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export { el };

/** The original words, with a translation that opens beneath them. Shared by the garden and the list. */
export function said(p: { text: string; lang: string; en?: string }, changed: () => void) {
  const orig = el('p', 'said'), span = el('span', 't', p.text), lang = langOf(p.lang);
  if (p.lang !== 'und') orig.lang = p.lang; orig.dir = isRtl(p.text) ? 'rtl' : 'ltr'; orig.append(span);
  if (p.text.length > 90) orig.classList.add('long');
  if (p.lang === VIEWER) return { orig, tr: null, toggle: null };
  const tr = el('div', 'tr'); tr.hidden = true;
  if (p.en) { tr.append(el('p', 'cap', p.lang === 'und' ? 'Translation' : `Translated from ${lang.english}`)); const q = el('p', 'tr-text'); q.lang = VIEWER; q.append(el('span', 't', p.en)); tr.append(q); }
  else { const q = el('p', 'cap wide'); q.append(el('span', 't', 'No translation yet. This prototype has no translation service, so your words stay as you wrote them.')); tr.append(q); }
  const toggle = el('button', 'quiet', 'Translate'); toggle.type = 'button'; toggle.setAttribute('aria-expanded', 'false');
  const flip = () => { tr.hidden = !tr.hidden; toggle.setAttribute('aria-expanded', String(!tr.hidden)); toggle.textContent = tr.hidden ? 'Translate' : 'Hide translation'; changed(); };
  toggle.onclick = flip; orig.classList.add('tappable');
  orig.onclick = () => { if (!getSelection()?.toString()) flip(); };
  return { orig, tr, toggle };
}

interface Word { plant: Plant; root: HTMLElement; body: HTMLElement; svg: SVGSVGElement; until: number; w: number; h: number; hold: boolean; pinned: boolean; x: number; y: number; below: boolean; dx: number; dy: number; leaving?: boolean }
export class Words {
  list: Word[] = [];
  onMeToo: (p: Plant, btn: HTMLButtonElement) => void = () => {};
  hasMine: (p: Plant) => boolean = () => false;
  constructor(private scene: Scene, private host: HTMLElement) { scene.onFrame.push((n) => this.tick(n)); }
  get max() { return this.scene.w < 700 ? 2 : 3; }

  open(p: Plant, opts: { pinned?: boolean; note?: string } = {}) {
    const had = this.list.find((w) => w.plant === p && !w.leaving);
    if (had) { had.until = performance.now() + 14000; return had; }
    if (opts.pinned) this.list.filter((w) => w.pinned).forEach((w) => this.close(w));
    while (this.list.filter((w) => !w.leaving).length >= this.max) this.close(this.list.find((w) => !w.leaving && !w.hold) ?? this.list.find((w) => !w.leaving)!);
    const root = el('article', 'word'), body = el('div', 'word-in'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = '<path class="stalk"/><path class="edge e1"/><path class="edge e2"/><path class="edge e3"/><path class="fill"/>';
    const w: Word = { plant: p, root, body, svg, until: 0, w: 0, h: 0, hold: false, pinned: !!opts.pinned, x: 0, y: 0, below: false, dx: 0, dy: 0 };
    const s = said(p, () => { this.shape(w); w.until = performance.now() + 16000; });
    body.append(s.orig); if (s.tr) body.append(s.tr);
    if (opts.note) body.append(el('p', 'cap note', opts.note));
    const acts = el('div', 'acts');
    if (!p.mine) { const b = el('button', 'metoo', this.hasMine(p) ? 'In your garden' : 'Me too'); b.type = 'button'; if (this.hasMine(p)) b.disabled = true; b.onclick = () => this.onMeToo(p, b); acts.append(b); }
    if (s.toggle) acts.append(s.toggle);
    if (p.mine && p.date) acts.prepend(el('span', 'cap', new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(p.date)));
    if (acts.childElementCount) body.append(acts);
    root.append(svg, body); this.host.append(root); this.list.push(w);
    root.onpointerenter = () => (w.hold = true); root.onpointerleave = () => (w.hold = root.contains(document.activeElement));
    root.addEventListener('focusin', () => (w.hold = true)); root.addEventListener('focusout', () => (w.hold = false));
    w.until = performance.now() + (opts.pinned ? 22000 : 9500 + p.text.length * 55);
    this.shape(w); this.place(w, true);
    document.fonts.ready.then(() => { if (!w.leaving) { this.shape(w); this.place(w, true); } });
    root.classList.add('in');
    return w;
  }
  close(w: Word) { if (!w || w.leaving) return; w.leaving = true; w.root.classList.add('out'); w.root.inert = true; setTimeout(() => { w.root.remove(); this.list = this.list.filter((q) => q !== w); }, 620); }
  clear() { [...this.list].forEach((w) => this.close(w)); }

  reshape(p: Plant) { const w = this.list.find((o) => o.plant === p && !o.leaving); if (w) { this.shape(w); w.dy = Math.min(w.dy, w.dy <= -24 - 60 && !w.below ? -24 - w.h : w.dy); this.place(w, false); w.until = performance.now() + 16000; } }
  private shape(w: Word) {
    const o = w.body.getBoundingClientRect(), rows: { l: number; r: number; t: number; b: number; tr?: boolean }[] = [], padX = 16;
    const add = (r: DOMRect, h: number, tr: boolean) => {
      const c = (r.top + r.bottom) / 2 - o.top, l = r.left - o.left - padX, R = r.right - o.left + padX, prev = rows[rows.length - 1];
      if (prev && Math.abs((prev.t + prev.b) / 2 - c) < h * 0.5) { prev.l = Math.min(prev.l, l); prev.r = Math.max(prev.r, R); } else rows.push({ l, r: R, t: c - h / 2, b: c + h / 2, tr });
    };
    w.body.querySelectorAll<HTMLElement>('.t, .cap:not(.wide), .acts > *').forEach((n) => {
      if (n.closest('[hidden]')) return; const g = document.createRange(); g.selectNodeContents(n);
      const line = n.classList.contains('t') ? parseFloat(getComputedStyle(n).lineHeight) || 26 : n.closest('.acts') ? 40 : 20;
      if (n.closest('.acts')) add(n.getBoundingClientRect(), line, false); else for (const r of g.getClientRects()) if (r.width > 1) add(r, line, !!n.closest('.tr'));
    });
    // The translation is one block, so its outline stays calm.
    const tr = rows.filter((r) => r.tr), l = Math.min(...tr.map((r) => r.l)), R = Math.max(...tr.map((r) => r.r)); tr.forEach((r) => { r.l = l; r.r = R; });
    if (!rows.length) return;
    rows[0].t -= 10; rows[rows.length - 1].b += rows.length && w.body.querySelector('.acts') ? 5 : 11;
    // No waists: a short line between two longer ones takes the narrower neighbour's width.
    for (let i = 1; i < rows.length - 1; i++) { rows[i].l = Math.min(rows[i].l, Math.max(rows[i - 1].l, rows[i + 1].l)); rows[i].r = Math.max(rows[i].r, Math.min(rows[i - 1].r, rows[i + 1].r)); }
    for (let i = 1; i < rows.length; i++) { const m = (rows[i - 1].b + rows[i].t) / 2; rows[i - 1].b = rows[i].t = m; }
    const d = contour(rows, 15); w.svg.querySelectorAll('.edge, .fill').forEach((p) => p.setAttribute('d', d));
    w.w = o.width; w.h = o.height;
  }
  /** Sit above the bloom if possible; otherwise wherever other people's words, and the plant itself, stay readable. */
  private place(w: Word, first: boolean) {
    const S = this.scene, head = S.head(w.plant), foot = S.toScreen(w.plant.x, w.plant.y), m = 14, tall = foot.y - head.y;
    const fit = (x: number, y: number) => ({ x: clamp(x, m, Math.max(m, S.w - w.w - m)), y: clamp(y, 12, Math.max(12, S.h - w.h - 12)) });
    if (first) {
      const cx = head.x - w.w / 2, up = -24 - w.h, side = 34, mid = tall * 0.4 - w.h / 2;
      const spots: [number, number, number][] = [[cx, up, 0], [cx, tall + 26, 5], [cx - w.w * 0.42, up, 3], [cx + w.w * 0.42, up, 3], [head.x + side, mid, 7], [head.x - side - w.w, mid, 7], [cx + w.w * 0.42, tall + 26, 8], [cx - w.w * 0.42, tall + 26, 8]];
      let best = 1e12;
      for (const [x, dy, fee] of spots) {
        const p = fit(x, head.y + dy), over = (l: number, t: number, r: number, b: number) => Math.max(0, Math.min(p.x + w.w, r) - Math.max(p.x, l)) * Math.max(0, Math.min(p.y + w.h, b) - Math.max(p.y, t));
        let cost = fee * 260 + over(head.x - 34, head.y - 8, head.x + 34, foot.y) * 3;
        for (const o of this.list) if (o !== w && !o.leaving) cost += over(o.x - 8, o.y - 8, o.x + o.w + 8, o.y + o.h + 8) * 4;
        if (cost < best) { best = cost; w.dx = x - head.x; w.dy = dy; w.below = dy > 0 && dy > tall; }
      }
    }
    const { x, y } = fit(head.x + w.dx, head.y + w.dy);
    w.x = x; w.y = y; w.root.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    const beside = w.dy > -w.h && !w.below, hx = head.x - x, hy = head.y - y;
    let from: [number, number], to: [number, number];
    if (beside) { from = [hx < 0 ? 0 : w.w, w.h / 2]; to = [hx + (hx < 0 ? 12 : -12), hy + tall * 0.25]; }
    else { from = [clamp(hx, 34, w.w - 34), w.below ? 0 : w.h]; to = [hx, w.below ? foot.y + 4 - y : hy - 4]; }
    const gap = beside ? (hx < 0 ? -to[0] : to[0] - w.w) : w.below ? from[1] - to[1] : to[1] - from[1], ex = to[0] - from[0], ey = to[1] - from[1];
    w.svg.querySelector('.stalk')!.setAttribute('d', gap > 3 && gap < 90 ? `M${from[0]} ${from[1]}C${from[0] + ex / 3 + 8} ${from[1] + ey / 3} ${from[0] + (ex * 2) / 3 - 8} ${from[1] + (ey * 2) / 3} ${to[0]} ${to[1]}` : '');
  }
  private tick(now: number) {
    for (const w of this.list) {
      if (w.leaving) continue;
      const s = this.scene.toScreen(w.plant.x, w.plant.y);
      if (s.x < -30 || s.x > this.scene.w + 30 || s.y < -10 || s.y > this.scene.h + reach(w.plant.look.species) * 0.7) { this.close(w); continue; }
      this.place(w, false);
      if (w.hold) w.until = Math.max(w.until, now + 3000);
      if (now > w.until && !this.scene.paused) this.close(w);
    }
  }
  /** Would words over this plant sit clear of the words already open? */
  roomFor(p: Plant) {
    const S = this.scene, h = S.head(p); if (!S.inView(p, 26) || p.g < 1 || h.y < 150) return false;
    const W = Math.min(300, S.w - 28), x = clamp(h.x - W / 2, 14, S.w - W - 14), y = h.y - 170;
    return !this.list.some((w) => !w.leaving && x < w.x + w.w + 10 && x + W > w.x - 10 && y < w.y + w.h + reach(w.plant.look.species) * 0.8 && y + 170 > w.y - 10);
  }
}
