/** Languages a person can write in. The opening is only a suggestion they can edit or delete. */
export interface Lang { code: string; own: string; english: string; opening: string; hint: string }
export const LANGS: Lang[] = [
  { code: 'en', own: 'English', english: 'English', opening: 'Alhamdulillah for ', hint: 'the first sip of water this morning' },
  { code: 'ar', own: 'العربية', english: 'Arabic', opening: 'الحمد لله على ', hint: '' },
  { code: 'bn', own: 'বাংলা', english: 'Bangla', opening: 'আলহামদুলিল্লাহ, ', hint: '' },
  { code: 'ur', own: 'اردو', english: 'Urdu', opening: 'الحمد للہ، ', hint: '' },
  { code: 'tr', own: 'Türkçe', english: 'Turkish', opening: 'Elhamdülillah, ', hint: '' },
  { code: 'id', own: 'Bahasa Indonesia', english: 'Indonesian', opening: 'Alhamdulillah, ', hint: '' },
  { code: 'ms', own: 'Bahasa Melayu', english: 'Malay', opening: 'Alhamdulillah, ', hint: '' },
  { code: 'fr', own: 'Français', english: 'French', opening: 'Al hamdoulillah pour ', hint: '' },
  { code: 'es', own: 'Español', english: 'Spanish', opening: 'Alhamdulillah por ', hint: '' },
  { code: 'de', own: 'Deutsch', english: 'German', opening: 'Alhamdulillah für ', hint: '' },
  { code: 'und', own: 'Another language', english: 'another language', opening: '', hint: '' },
];
export const langOf = (code: string) => LANGS.find((l) => l.code === code) ?? LANGS[LANGS.length - 1];
export const defaultLang = () => {
  const c = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return LANGS.some((l) => l.code === c) ? c : 'en';
};
/** Translations are offered into the language the reader's browser speaks. */
export const VIEWER = defaultLang();
export const isRtl = (text: string) => /^[^\p{L}]*[\u0590-\u08ff\ufb1d-\ufefc]/u.test(text);

/** Correct the chosen language only when the script plainly contradicts it. */
export function detect(text: string, chosen: string): string {
  const n = (re: RegExp) => (text.match(re) || []).length;
  const arab = n(/[\u0600-\u06ff]/g), beng = n(/[\u0980-\u09ff]/g), latin = n(/[A-Za-zÀ-ɏ]/g);
  const other = n(/\p{L}/gu) - n(/[\u0600-\u06ff\u0980-\u09ff]/g) - latin;
  const top = Math.max(arab, beng, latin, other);
  if (top <= 0) return chosen;
  if (top === beng) return 'bn';
  if (top === arab) {
    if (/[ٹڈڑںےہھ]/.test(text)) return 'ur';
    return chosen === 'ur' || chosen === 'ar' ? chosen : 'ar';
  }
  if (top === latin) return ['bn', 'ar', 'ur'].includes(chosen) ? 'und' : chosen;
  return 'und';
}
