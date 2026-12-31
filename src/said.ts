import { langOf, VIEWER, isRtl } from './lang';

const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = '', text = '') => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export { el };

/** The original words, with a translation that opens beneath them. Shared by the world and the list. */
export function said(p: { text: string; lang: string; en?: string }, changed: () => void) {
  const orig = el('p', 'said'), span = el('span', 't', p.text), lang = langOf(p.lang);
  if (p.lang !== 'und') orig.lang = p.lang; orig.dir = isRtl(p.text) ? 'rtl' : 'ltr'; orig.append(span);
  if (p.text.length > 90) orig.classList.add('long');
  if (p.lang === VIEWER) return { orig, tr: null, toggle: null };
  const tr = el('div', 'tr'); tr.hidden = true;
  if (p.en) { tr.append(el('p', 'cap-s', p.lang === 'und' ? 'Translation' : `Translated from ${lang.english}`)); const q = el('p', 'tr-text'); q.lang = VIEWER; q.append(el('span', 't', p.en)); tr.append(q); }
  else { const q = el('p', 'cap-s'); q.append(el('span', 't', 'No translation yet. This prototype has no translation service, so your words stay as you wrote them.')); tr.append(q); }
  const toggle = el('button', 'quiet', 'Translate'); toggle.type = 'button'; toggle.setAttribute('aria-expanded', 'false');
  const flip = () => { tr.hidden = !tr.hidden; toggle.setAttribute('aria-expanded', String(!tr.hidden)); toggle.textContent = tr.hidden ? 'Translate' : 'Hide translation'; changed(); };
  toggle.onclick = flip; orig.classList.add('tappable');
  orig.onclick = () => { if (!getSelection()?.toString()) flip(); };
  return { orig, tr, toggle };
}
