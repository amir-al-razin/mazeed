import { langOf, VIEWER, isRtl } from './lang';

const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = '', text = '') => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export { el };
export interface Told { text: string; lang: string; en?: string; /** the translation, once fetched */ tr?: string }

/** The original words, with a translation that opens beneath them. Shared by the world and the list.
 *  fetch: how to get an automatic translation. Without it, only a line we translated ourselves offers one. */
export function said(p: Told, changed: () => void, fetch?: () => Promise<string | null>) {
  const orig = el('p', 'said'), span = el('span', 't', p.text), lang = langOf(p.lang);
  if (p.lang !== 'und') orig.lang = p.lang; orig.dir = isRtl(p.text) ? 'rtl' : 'ltr'; orig.append(span);
  if (p.text.length > 90) orig.classList.add('long');
  if (p.lang === VIEWER || (!fetch && (!p.en || p.lang === 'en'))) return { orig, tr: null, toggle: null };
  const tr = el('div', 'tr'), label = el('p', 'cap-s'), q = el('p', 'tr-text'); tr.hidden = true; tr.append(label, q); const from = p.lang === 'und' ? '' : ` from ${lang.english}`;
  const put = (text: string, code: string, auto: boolean) => { label.textContent = `Translated${auto ? ' automatically' : ''}${from}`; q.lang = code; q.dir = isRtl(text) ? 'rtl' : 'ltr'; q.replaceChildren(el('span', 't', text)); };
  let asked = false;
  const fill = async () => {
    if (!fetch) return put(p.en!, 'en', false); if (p.tr) return put(p.tr, VIEWER, true); if (asked) return; asked = true; label.textContent = 'Translating'; q.replaceChildren();
    const t = await fetch(); asked = false; if (t) { p.tr = t; put(t, VIEWER, true); } else label.textContent = 'No translation just now. These are the writer’s own words.'; changed();
  };
  const toggle = el('button', 'quiet', 'Translate'); toggle.type = 'button'; toggle.setAttribute('aria-expanded', 'false'); label.setAttribute('role', 'status');
  const flip = () => { tr.hidden = !tr.hidden; if (!tr.hidden) fill(); toggle.setAttribute('aria-expanded', String(!tr.hidden)); toggle.textContent = tr.hidden ? 'Translate' : 'Hide translation'; changed(); };
  toggle.onclick = flip; orig.classList.add('tappable');
  orig.onclick = () => { if (!getSelection()?.toString()) flip(); };
  return { orig, tr, toggle };
}
