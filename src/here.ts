/** "3 people here now": a few quiet words under the title. Alone, or when the number is not known, there is nothing. */
import { isRtl } from './lang';
/** The language it is shown in. The buttons are in English only, so this is too; the other languages below wait for the day the whole interface is translated. */
const SHOWN = 'en';
/** {n} stands for the number. It is never said below two. Arabic has its own words for two, a few, and many. */
const SAY: Record<string, string | Partial<Record<Intl.LDMLPluralRule, string>>> = {
  en: '{n} people here now', bn: 'এখন এখানে {n} জন আছেন', ur: 'اس وقت یہاں {n} لوگ ہیں', tr: 'Şu an burada {n} kişi var', id: '{n} orang di sini sekarang', ms: '{n} orang di sini sekarang', fr: '{n} personnes ici en ce moment', es: '{n} personas aquí ahora', de: 'Gerade sind {n} Menschen hier',
  ar: { two: 'شخصان هنا الآن', few: '{n} أشخاص هنا الآن', many: '{n} شخصًا هنا الآن', other: '{n} شخص هنا الآن' },
};
/** Where there is little room beside the buttons or the verse. */
const BRIEF: typeof SAY = { en: '{n} here now', bn: 'এখানে {n} জন', ur: 'یہاں {n} لوگ', tr: '{n} kişi burada', id: '{n} di sini', ms: '{n} di sini', fr: '{n} ici', es: '{n} aquí', de: '{n} hier', ar: { two: 'اثنان هنا', other: '{n} هنا الآن' } };
/** The sentence in three parts, with the number in the middle. */
export function words(n: number, lang = SHOWN, brief = false): [string, string, string] {
  const all = brief ? BRIEF : SAY, s = all[lang] ?? all.en, t = typeof s === 'string' ? s : (s[new Intl.PluralRules(lang).select(n)] ?? s.other!), [a, b] = t.split('{n}'); return b === undefined ? [t, '', ''] : [a, new Intl.NumberFormat(lang).format(n), b];
}
export class Here {
  private shown = 0; private want = 0; private timer = 0; private parts: HTMLElement[]; private e: HTMLElement; private room: () => number;
  /** `room` is how wide it may be. */
  constructor(e: HTMLElement, room: () => number) { this.room = room; this.e = e; e.lang = SHOWN; e.dir = isRtl(words(3).join('')) ? 'rtl' : 'ltr'; this.parts = [...e.querySelectorAll<HTMLElement>('.here-t > span')]; }
  /** null: not known just now. Comings show soon and goings a little later, so somebody reloading the page does not make it flicker. */
  set(n: number | null) {
    if (n === null) { clearTimeout(this.timer); this.want = 0; void this.show(); return; }
    const w = n > 1 ? n : 0; if (w === this.want) return; this.want = w; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.show(), w > this.shown ? 1200 : 4000);
  }
  /** The full words if they fit, otherwise the short ones. */
  private fit(n: number) {
    const full = words(n), c = document.createElement('canvas').getContext('2d')!; c.font = getComputedStyle(this.parts[0]).font; const w = c.measureText(full.join('')).width;
    return w + 11 > this.room() ? words(n, SHOWN, true) : full;
  }
  /** The screen was turned: say it in the words that fit now. */
  turned() { if (this.shown) { const w = this.fit(this.shown); this.parts.forEach((p, i) => (p.textContent = w[i])); } }
  private async show() {
    const n = this.want; if (n === this.shown) return; const was = this.shown; this.shown = n; if (!n) { this.e.classList.remove('on'); return; }
    const w = this.fit(n), put = () => this.parts.forEach((p, i) => { if (p.textContent !== w[i]) p.textContent = w[i]; }); if (!was) { put(); this.e.classList.add('on'); return; }
    // Only what changes fades: the number, and the words around it when the language needs others.
    const turn = this.parts.filter((p, i) => p.textContent !== w[i]); turn.forEach((p) => p.classList.add('off')); await new Promise((r) => setTimeout(r, 700)); if (this.shown !== n) return turn.forEach((p) => p.classList.remove('off')); put(); this.parts.forEach((p) => p.classList.remove('off'));
  }
}
