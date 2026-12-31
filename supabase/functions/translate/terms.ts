/**
 * Words of worship that a general translator tends to flatten ("Thank God", "Praise the Lord").
 * They are kept as words Muslims use in the target language instead of being translated.
 * Each row: how it is written, then how it should read. `latin` is used for every Latin-script language without its own form.
 */
type Row = { from: RegExp; latin: string; ar?: string; ur?: string; bn?: string; tr?: string; fr?: string };
const w = (s: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${s})(?![\\p{L}\\p{M}])`, 'giu');
const ROWS: Row[] = [
  { from: w('الحمد لله|الحمدلله|الحمد للہ|الحمدللہ|আলহামদুলিল্লাহ|আলহামদু লিল্লাহ|al ?hamdu ?li?l+ah|elhamdülillah|al hamdoulillah'), latin: 'Alhamdulillah', ar: 'الحمد لله', ur: 'الحمد للہ', bn: 'আলহামদুলিল্লাহ', tr: 'Elhamdülillah', fr: 'Al hamdoulillah' },
  { from: w('سبحان الله|سبحان اللہ|সুবহানাল্লাহ|subhan ?allah|sübhanallah'), latin: 'SubhanAllah', ar: 'سبحان الله', ur: 'سبحان اللہ', bn: 'সুবহানাল্লাহ', tr: 'Sübhanallah' },
  { from: w('ما شاء الله|ماشاء الله|ما شاء اللہ|ماشاءاللہ|মাশাআল্লাহ|মাশাল্লাহ|ma ?sha ?a?llah|maşallah'), latin: 'MashaAllah', ar: 'ما شاء الله', ur: 'ماشاء اللہ', bn: 'মাশাআল্লাহ', tr: 'Maşallah' },
  { from: w('إن شاء الله|ان شاء الله|ان شاء اللہ|ইনশাআল্লাহ|ইনশাল্লাহ|in ?sha ?a?llah|inşallah'), latin: 'InshaAllah', ar: 'إن شاء الله', ur: 'ان شاء اللہ', bn: 'ইনশাআল্লাহ', tr: 'İnşallah' },
  { from: w('الله أكبر|الله اكبر|اللہ اکبر|আল্লাহু আকবার|allahu akbar|allahuekber'), latin: 'Allahu akbar', ar: 'الله أكبر', ur: 'اللہ اکبر', bn: 'আল্লাহু আকবার', tr: 'Allahuekber' },
  { from: w('أستغفر الله|استغفر الله|استغفر اللہ|আস্তাগফিরুল্লাহ|astaghfirullah|estağfirullah'), latin: 'Astaghfirullah', ar: 'أستغفر الله', ur: 'استغفر اللہ', bn: 'আস্তাগফিরুল্লাহ', tr: 'Estağfirullah' },
  { from: w('الله|اللہ|আল্লাহ|allah'), latin: 'Allah', ar: 'الله', ur: 'اللہ', bn: 'আল্লাহ' },
  { from: w('سجود|السجود|سجدہ|سجدے|সিজদা|সেজদা|সিজদায়|sujood|sujud|secde'), latin: 'sujood', ar: 'السجود', ur: 'سجدہ', bn: 'সিজদা', tr: 'secde' },
  { from: w('الفجر|فجر|ফজর|fajr|subuh'), latin: 'Fajr', ar: 'الفجر', ur: 'فجر', bn: 'ফজর' },
  { from: w('الإفطار|افطار|ইফতার|iftar|berbuka'), latin: 'iftar', ar: 'الإفطار', ur: 'افطار', bn: 'ইফতার' },
  { from: w('الأذان|اذان|আজান|আযান|adhan|azan|ezan'), latin: 'adhan', ar: 'الأذان', ur: 'اذان', bn: 'আজান', tr: 'ezan' },
  { from: w('دعا|দোয়া|দু.?আ|dua|du.a'), latin: 'dua', ur: 'دعا', bn: 'দোয়া' },
  { from: w('بركة|برکت|বরকত|barakah|bereket'), latin: 'barakah', ar: 'بركة', ur: 'برکت', bn: 'বরকত', tr: 'bereket' },
  { from: w('رزق|রিজিক|রিযিক|rizq|rızık|rezeki'), latin: 'rizq', ar: 'رزق', ur: 'رزق', bn: 'রিজিক', tr: 'rızık' },
  { from: w('تقوى|تقویٰ|তাকওয়া|taqwa'), latin: 'taqwa', ar: 'تقوى', ur: 'تقویٰ', bn: 'তাকওয়া' },
];
const NAMES_ALLAH = /الله|لله|اللہ|للہ|আল্লাহ|লিল্লাহ|allah|llah/iu;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

/** For ordinary translators: safe HTML in which the words of worship are already set and marked "leave alone". */
export function guard(text: string, to: string): string {
  let out = esc(text.replace(/[\u064b-\u065f\u0670\u0640]/g, '')); const kept: string[] = [];
  for (const r of ROWS) { const word = (r as Record<string, unknown>)[to] as string | undefined ?? (['ar', 'ur', 'bn'].includes(to) ? undefined : r.latin); if (word) out = out.replace(r.from, () => `\ue000${String.fromCharCode(0xe100 + kept.push(word) - 1)}`); }
  return out.replace(/\ue000(.)/g, (_, c) => `<b class="notranslate">${kept[c.charCodeAt(0) - 0xe100]}</b>`);
}
/** Back to plain text, keeping Allah as Allah where the writer said so. */
export function settle(html: string, source: string): string {
  let t = unesc(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').replace(/ ([,.!?;:،۔।])/g, '$1').trim();
  if (NAMES_ALLAH.test(source)) t = t.replace(/\bGod\b/g, 'Allah');
  return t;
}
