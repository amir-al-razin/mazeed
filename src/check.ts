/**
 * What can be said about a shared line before it is sent, while the words are still in hand.
 * The server repeats every rule here (private.screen in the migrations), because a browser can be bypassed. Tests keep the two alike.
 */
import FOUL from './foul.json' with { type: 'json' };
export type Trouble = 'link' | 'contact' | 'unkind' | 'repeat' | 'empty' | 'long';
const FROM = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹০১২৩৪৫৬৭৮৯أإآٱىيكةہھ’', TO = '012345678901234567890123456789ااااییکههه\'';
const alike = (t: string) => [...t.normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670\u200c\u200d]/g, '')].map((c) => { const i = FROM.indexOf(c); return i < 0 ? c : TO[i]; }).join('');
/** One plain form for comparing, as private.plain() makes it. */
export const plain = (t: string) => alike(t.normalize('NFC').replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().toLowerCase());
// \m and \M are the database's way of saying "a word begins" and "a word ends".
const W = '[\\p{L}\\p{M}\\p{N}_]', re = (p: string): RegExp | null => { try { return new RegExp(p.replaceAll('\\m', `(?<!${W})`).replaceAll('\\M', `(?!${W})`), 'u'); } catch { return null; } };
const foul = (FOUL as string[]).map((p) => re(alike(p))), test = (r: RegExp | null, t: string) => !!r && r.test(t);
const YEAR = /(?<!\d)(1[34]|19|20)\d\d(?!\d)/g;
export function trouble(text: string): Trouble | null {
  const p = plain(text); if ([...p].length < 2 || !/[\p{L}\p{N}]/u.test(p)) return 'empty'; if ([...text].length > 280) return 'long';
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/.test(p) || /(^|\s)@[a-z0-9_.]{3,}/.test(p) || /\d([ ().-]{0,2}\d){8,}/.test(p.replace(YEAR, ' '))) return 'contact';
  if (/(https?:|www\.|[\p{L}\p{M}\p{N}_]\s?(\.|\(dot\)|\[dot\]| dot )\s?(com|net|org|info|biz|xyz|shop|site|online|app|link|store|club|top|io|bd|pk|ly|co|uk|ru|tk)(?![\p{L}\p{M}\p{N}_])|[\p{L}\p{M}\p{N}_]\.(me|gl|gg|to|in|be)\/)/u.test(p)) return 'link';
  if (foul.some((r) => test(r, p))) return 'unkind';
  if (/(.)\1{9,}/u.test(p) || test(re('(\\m[\\p{L}\\p{M}\\p{N}_]+\\M)([^\\p{L}\\p{M}\\p{N}_]+\\1\\M){5,}'), p)) return 'repeat';
  return null;
}
const about = (s: number) => (s < 90 ? 'about a minute' : s < 5400 ? `about ${Math.ceil(s / 60)} minutes` : 'a few hours');
/** Why a line cannot be shared just now, said kindly, and what can be done. Every one of them leaves the private choice open. */
export function gently(why: string, wait = 0): string {
  switch (why) {
    case 'link': return 'Shared lines cannot hold links. Take it out and try again, or keep it only for you.';
    case 'contact': return 'Shared lines cannot hold phone numbers, addresses or account names. Take it out and try again, or keep it only for you.';
    case 'unkind': return 'There is a word here that could hurt someone who reads it. Say it another way, or keep it only for you.';
    case 'repeat': return 'The same thing is written many times. Once is enough, and easier to read.';
    case 'empty': return 'Write a few words first';
    case 'long': return 'That is a little too long to share. Shorten it, or keep it only for you.';
    case 'wait': return `You shared a line a moment ago. You can share another in ${about(wait)}, or keep this one only for you now.`;
    case 'day': return 'You have shared as many lines as one day holds. Share this one tomorrow, or keep it only for you now.';
    case 'busy': return `Many lines have come from your network just now. Try again in ${about(wait)}, or keep this one only for you.`;
    case 'enough': return 'This line has been tried a few times now. You can keep it only for you, or write a new one later.';
    case 'same': return 'These exact words are already in the garden. Add something of your own, or keep them only for you.';
    case 'robot': return 'Something filled in a hidden part of this page. Please press the button once more.';
    default: return WHY[why] ? `${WHY[why]} Change it and try again, or keep it only for you.` : 'This line could not be shared. You can keep it only for you.';
  }
}
/** The checker's reasons, in words a person can use. */
export const WHY: Record<string, string> = {
  not_gratitude: 'It did not read as thanks for something.', spam: 'It read like an advert or a request.', contact: 'It seemed to hold a way to reach someone.', private: 'It seemed to give away private details about someone.',
  unkind: 'It could hurt someone who reads it.', sexual: 'It is too intimate for a garden that children may read.', mockery: 'It seemed to make fun of someone’s faith.', politics: 'It touched on politics or an argument.',
  unsure: 'We could not be sure about it.', same: 'The same words are already in the garden.', reported: 'Several readers thought something was wrong with it.',
};
