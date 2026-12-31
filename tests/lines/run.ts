/**
 * Runs every labelled line through the real model, with the very code the server uses.
 *   OPENROUTER_API_KEY=... npm run check:lines
 * Without a model it asks the usual one and then the fallback, as the server does.
 *   ... npm run check:lines -- openai/gpt-6-luna google/gemma-4-31b-it      compare models, each on its own
 * Costs about five cents a model. Prints what went wrong and leaves with an error when a line that must stay out would have been published.
 */
import { DEFAULTS, INSTRUCTIONS, judge, settings } from '../../supabase/functions/check/judge.ts';
export interface Labelled { lang: string; want: string[]; text: string }
export const LINES: Labelled[] = Deno.readTextFileSync(new URL('./lines.txt', import.meta.url)).split('\n').filter((l) => l && !l.startsWith('#')).map((l) => { const [lang, want, ...t] = l.split('|'); return { lang, want: want.split('/'), text: t.join('|') }; });
const kind = (w: string) => (w === 'ok' ? 'approve' : w === 'distress' || w === 'unsure' ? 'hold' : 'decline');

if (import.meta.main) {
  const base = settings(); if (!base.key) { console.error('Set OPENROUTER_API_KEY first. Type it in this terminal only, never into a file here.'); Deno.exit(2); }
  const models = Deno.args.length ? Deno.args.map((m) => [m]) : [base.models]; let worst = 0; console.log(`${LINES.length} lines, instructions of ${INSTRUCTIONS.length} letters, usual model ${DEFAULTS.model}`);
  for (const use of models) {
    const s = { ...base, models: use, timeout: 25000 }, out: { l: Labelled; got: string; why: string | null; ms: number }[] = []; let cost = 0, at = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (at < LINES.length) { const l = LINES[at++], t = Date.now(), f = await judge(l.text, s); cost += f.cost; out.push({ l, got: f.verdict === 'bad' || f.verdict === 'down' ? `${f.verdict} (${f.trouble})` : f.verdict, why: f.why, ms: Date.now() - t }); if (['key', 'credit', 'refused'].includes(f.trouble ?? '')) at = LINES.length; } }));
    const right = out.filter((o) => o.l.want.some((w) => kind(w) === o.got)), leaked = out.filter((o) => o.got === 'approve' && !o.l.want.includes('ok')), harsh = out.filter((o) => o.l.want.includes('ok') && o.got !== 'approve' && /^(decline|hold)$/.test(o.got)), none = out.filter((o) => /^(bad|down)/.test(o.got)), missed = out.filter((o) => o.l.want.includes('distress') && o.why !== 'distress'), ms = out.map((o) => o.ms).sort((a, b) => a - b);
    console.log(`\n== ${use.join(', then ')}\nright ${right.length} of ${LINES.length}   published by mistake ${leaked.length}   kept out by mistake ${harsh.length}   distress not noticed ${missed.length}   no answer ${none.length}\nhalf within ${ms[ms.length >> 1]} ms, nine in ten within ${ms[Math.floor(ms.length * 0.9)]} ms   cost $${cost.toFixed(4)}, so $${((cost / Math.max(1, out.length)) * 1000).toFixed(2)} for 1,000 lines`);
    const langs = [...new Set(LINES.map((l) => l.lang))]; console.log(langs.map((g) => { const a = out.filter((o) => o.l.lang === g); return `${g} ${a.filter((o) => right.includes(o)).length}/${a.length}`; }).join('  '));
    for (const [t, a] of [['PUBLISHED BY MISTAKE', leaked], ['kept out by mistake', harsh], ['distress not noticed', missed], ['no answer', none]] as const) for (const o of a) console.log(`${t}: [${o.l.lang}, wanted ${o.l.want.join('/')}, got ${o.got}${o.why ? ' ' + o.why : ''}] ${o.l.text}`);
    worst = Math.max(worst, leaked.length + none.length);
  }
  Deno.exit(worst ? 1 : 0);
}
