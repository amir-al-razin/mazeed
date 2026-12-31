import '../style.css';
import './page.css';
import { createClient } from '@supabase/supabase-js';
import { isRtl, langOf } from '../lang';
import { el } from '../said';

// The page itself holds nothing. Every list and every decision is checked again by the server.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined, KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined, REVIEWER = 'reviewer@mazeed.invalid';
interface Item { id: string; text: string; lang: string; status: string; flags: string[]; reply: string | null; created_on: string; parent_text: string | null; reports: string[] | null; translations: { lang: string; text: string }[] | null }
const FLAGS: Record<string, string> = { distress: 'May be in distress', abuse: 'Unkind word?', spam: 'Selling or spam?', contact: 'Contact details?', link: 'A link?', repeat: 'Same words sent before' }, WHY: Record<string, string> = { harmful: 'unkind or harmful', private: 'private details', translation: 'wrong translation', other: 'something else' };
const HINT: Record<string, string> = { waiting: 'Does it name someone, or say where they are? Is it kind? If you cannot read the language, leave it for now.', reported: 'Readers thought something was wrong with these. They are still shared until you decide.', up: 'Everyone can see these.', hidden: 'Taken out of the shared garden. Deleted after 30 days.', declined: 'Never shown to anyone. Deleted after 30 days.', problems: 'Things that broke in the app in the last 14 days. Nothing here says who it happened to.' };
const db = URL_ && KEY ? createClient(URL_, KEY, { auth: { storageKey: 'mazeed.review' } }) : null;
let tab = 'waiting', skip = 0, turn = 0;
const button = (t: string, cls: string, f: () => void) => { const b = el('button', cls, t); b.type = 'button'; b.onclick = f; return b; };
let toastT = 0; function toast(t: string, undo?: () => void) { const p = $('toast'); p.replaceChildren(document.createTextNode(t)); if (undo) p.append(button('Undo', 'quiet', () => { p.replaceChildren(); undo(); })); clearTimeout(toastT); toastT = window.setTimeout(() => p.replaceChildren(), 8000); }

async function decide(i: Item, what: string, reply?: string): Promise<boolean> {
  const { data, error } = await db!.rpc('review_decide', { p_id: i.id, p_do: what, p_reply: reply ?? null });
  if (error) { if (error.code === '42501' || error.code === 'PGRST301') return door('Please sign in again.'), false; toast('That was not saved. Check your connection and try again.'); return false; }
  if (!data.ok) { toast(data.why === 'gone' ? 'The writer has taken this line back.' : 'That did not work.'); return data.why === 'gone'; } return true;
}
const DONE: Record<string, string> = { up: 'Shared with everyone', declined: 'Declined', hidden: 'Hidden', keep: 'Kept. The reports are cleared', untranslate: 'Translation removed' };
function card(i: Item) {
  const li = el('li'), t = el('p', 'said', i.text); li.tabIndex = -1; t.dir = isRtl(i.text) ? 'rtl' : 'ltr'; if (i.lang !== 'und') t.lang = i.lang; if (i.text.length > 90) t.classList.add('long'); const acts = el('div', 'acts');
  const act = async (what: string) => { acts.querySelectorAll('button').forEach((b) => (b.disabled = true)); if (!(await decide(i, what))) { acts.querySelectorAll('button').forEach((b) => (b.disabled = false)); return; } const next = (li.nextElementSibling ?? li.previousElementSibling) as HTMLElement | null; if (what === 'untranslate') { li.querySelector('.trs')?.remove(); toast(DONE[what]); acts.querySelectorAll('button').forEach((b) => (b.disabled = false)); return; } li.remove(); next?.focus({ preventScroll: true }); toast(DONE[what], what === 'keep' ? undefined : async () => { if (await decide(i, i.status)) open(tab); }); count(); if (!$('items').children.length) open(tab); };
  const flags = i.flags.map((f) => FLAGS[f] ?? f).concat((i.reports ?? []).map((r) => 'Reported: ' + (WHY[r] ?? r))); if (flags.length) { const f = el('p', 'flags', flags.join('. ')); if (i.flags.includes('distress')) f.classList.add('care'); li.append(f); }
  li.append(t); if (i.parent_text) { const p = el('p', 'fine', 'Reminded by: '); const q = el('span', '', i.parent_text); q.dir = 'auto'; p.append(q); li.append(p); }
  li.append(el('p', 'fine', `${i.lang === 'und' ? 'Language not known' : langOf(i.lang).english}, ${new Date(i.created_on + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`));
  if (i.translations?.length) { const d = el('div', 'trs'); for (const x of i.translations) { const p = el('p', 'fine', `In ${langOf(x.lang).english}: `), q = el('span', '', x.text); q.dir = 'auto'; p.append(q); d.append(p); } d.append(button('Remove translation', 'quiet', () => act('untranslate'))); li.append(d); }
  if (i.flags.includes('distress')) {
    const f = el('form', 'word'), l = el('label', '', 'A private word to the writer. They see it in their own garden, on the device they wrote from.'), a = el('textarea'), b = el('button', 'quiet', i.reply ? 'Change it' : 'Send it'); a.maxLength = 400; a.rows = 3; a.dir = 'auto'; a.id = 'w-' + i.id; l.htmlFor = a.id; a.value = i.reply ?? ''; f.append(l, a, b);
    f.onsubmit = async (e) => { e.preventDefault(); if (await decide(i, 'reply', a.value)) toast(a.value.trim() ? 'They will see it the next time they open Mazeed' : 'Removed'); }; li.append(f);
  }
  if (i.status === 'waiting') acts.append(button('Share it', i.flags.includes('distress') ? 'line' : 'solid', () => act('up')), button('Decline', 'line', () => act('declined')));
  else if (i.status === 'up') { acts.append(button('Hide it', tab === 'reported' ? 'solid' : 'line', () => act('hidden'))); if (tab === 'reported') acts.append(button('Keep it', 'line', () => act('keep'))); }
  else acts.append(button('Share it', 'line', () => act('up')));
  li.append(acts); return li;
}
const numbers = (d: { waiting: number; reported: number }) => { const set = (k: string, t: string, n: number) => ($('tabs').querySelector(`[data-show=${k}]`)!.textContent = n ? `${t} ${n}` : t); set('waiting', 'Waiting', d.waiting); set('reported', 'Reported', d.reported); document.title = d.waiting ? `${d.waiting} waiting, Mazeed` : 'Review, Mazeed'; };
const list = (show: string, from: number) => db!.rpc('review_list', { p_show: show, p_find: show === 'waiting' ? '' : $<HTMLInputElement>('find').value.trim(), p_skip: from });
async function count() { const { data } = await list('waiting', 0); if (data) numbers(data); }
async function open(show: string, more = false) {
  const me = ++turn; tab = show; if (!more) { skip = 0; $('items').replaceChildren(el('li', 'fine', 'Loading')); } $('older').hidden = true; $('hint').textContent = HINT[show]; $('find-row').hidden = show === 'waiting' || show === 'reported' || show === 'problems';
  $('tabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.show === show)));
  const { data, error } = show === 'problems' ? await db!.rpc('review_problems') : await list(show, skip); if (me !== turn) return;
  if (error) { if (error.code === '42501' || error.code === 'PGRST301') return door('This account may not review.'); $('items').replaceChildren(el('li', 'fine', 'The server could not be reached. '), button('Try again', 'quiet', () => open(show))); return; }
  if (!more) $('items').replaceChildren(); if (show === 'problems') { $('items').append(...(data as { day: string; version: string; place: string; message: string; n: number }[]).map((e) => { const li = el('li'); li.append(el('p', '', e.message), el('p', 'fine', `${e.day}, ${e.n} time${e.n === 1 ? '' : 's'}, ${e.place || 'place not known'}, version ${e.version}`)); return li; })); if (!data.length) $('items').append(el('li', 'fine', 'Nothing has gone wrong')); return; }
  numbers(data); const items = data.items as Item[]; skip += items.length; $('items').append(...items.map(card)); $('older').hidden = items.length < 25; if (!$('items').children.length) $('items').append(el('li', 'fine', { waiting: 'Nothing is waiting. You are up to date.', reported: 'Nobody has reported anything.' }[show] ?? 'Nothing here'));
}
function door(why = '') { $('room').hidden = true; $('door').hidden = false; $('door-err').textContent = why; $('items').replaceChildren(); document.title = 'Review, Mazeed'; }
function enter() { $('door').hidden = true; $('room').hidden = false; open('waiting'); }
$('tabs').onclick = (e) => { const s = (e.target as HTMLElement).dataset.show; if (s) { $<HTMLInputElement>('find').value = ''; open(s); } };
$('older').onclick = () => { if (tab === 'waiting') skip = $('items').children.length; open(tab, true); }; let typing = 0; $('find').oninput = () => { clearTimeout(typing); typing = window.setTimeout(() => open(tab), 350); };
$('out').onclick = async () => { await db!.auth.signOut({ scope: 'local' }); door(); };
$<HTMLFormElement>('door').onsubmit = async (e) => {
  e.preventDefault(); const go = $<HTMLButtonElement>('door-go'); go.disabled = true; const { error } = await db!.auth.signInWithPassword({ email: REVIEWER, password: $<HTMLInputElement>('pw').value.trim() }); go.disabled = false;
  if (error) { $('door-err').textContent = error.status === 429 ? 'Too many tries. Wait five minutes.' : error.status === 400 ? 'That is not the password.' : 'The server could not be reached. Try again.'; return; } $<HTMLInputElement>('pw').value = ''; enter();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('room').hidden) count(); });
if (!db) { $('main').replaceChildren(el('h1', '', 'Review'), el('p', '', 'This copy of Mazeed is not connected to a server, so there is nothing to review.')); } else db.auth.getSession().then(({ data }) => (data.session ? enter() : door()));
