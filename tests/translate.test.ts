// The translation providers, against a stand-in on this computer. No key and no outside request.
import { chosen } from '../supabase/functions/translate/providers.ts';
import { guard, settle } from '../supabase/functions/translate/terms.ts';
const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}\n got ${JSON.stringify(a)}\nwant ${JSON.stringify(b)}`); };
const set = (o: Record<string, string>) => { for (const k of ['PROVIDER', 'KEY', 'REGION', 'MODEL', 'BASE_URL']) Deno.env.delete('TRANSLATE_' + k); for (const [k, v] of Object.entries(o)) Deno.env.set('TRANSLATE_' + k, v); };
const stand = (port: number, answer: (req: Request, body: any) => unknown) => Deno.serve({ port, hostname: '127.0.0.1', onListen() {} }, async (r) => { const b = await r.json(); return Response.json(answer(r, b)); });

Deno.test('words of worship are set before translating', () => {
  eq(guard('الحمد لله على أول رشفة ماء', 'en'), '<b class="notranslate">Alhamdulillah</b> على أول رشفة ماء');
  eq(guard('আলহামদুলিল্লাহ, ফজর <b>', 'en').includes('&lt;b&gt;'), true); eq(guard('الحمد للہ، بچہ فجر تک سویا', 'en').match(/>(\w+)</g), ['>Alhamdulillah<', '>Fajr<']);
  eq(guard('والله', 'en'), 'والله', 'a word that only contains it is left alone'); eq(guard('Elhamdülillah', 'fr').includes('Al hamdoulillah'), true); eq(guard('alhamdulillah', 'bn').includes('আলহামদুলিল্লাহ'), true);
  eq(settle('<span translate="no">Alhamdulillah</span> , God is kind &amp; &#39;near&#39;', 'الله'), "Alhamdulillah, Allah is kind & 'near'"); eq(settle('oh my God', 'mon dieu'), 'oh my God');
});
Deno.test('without a provider or a key there is none', () => { set({}); eq(chosen(), null); set({ PROVIDER: 'google' }); eq(chosen(), null); set({ PROVIDER: 'nobody', KEY: 'k' }); eq(chosen(), null); });
Deno.test('google', async () => {
  const s = stand(55391, (r, b) => { eq(r.headers.get('x-goog-api-key'), 'k'); eq([b.source, b.target, b.format], ['ar', 'en', 'html']); return { data: { translations: [{ translatedText: '<span translate="no" class="notranslate">Alhamdulillah</span> for water' }] } }; });
  set({ PROVIDER: 'google', KEY: 'k', BASE_URL: 'http://127.0.0.1:55391' }); eq(await chosen()!.use('الحمد لله على الماء', 'ar', 'en'), 'Alhamdulillah for water'); await s.shutdown();
});
Deno.test('azure', async () => {
  const s = stand(55392, (r, b) => { const q = new URL(r.url).searchParams; eq([q.get('from'), q.get('to'), q.get('textType'), r.headers.get('ocp-apim-subscription-region')], [null, 'en', 'html', 'southeastasia']); return [{ translations: [{ text: b[0].Text }] }]; });
  set({ PROVIDER: 'azure', KEY: 'k', REGION: 'southeastasia', BASE_URL: 'http://127.0.0.1:55392' }); eq(await chosen()!.use('আলহামদুলিল্লাহ', 'und', 'en'), 'Alhamdulillah'); await s.shutdown();
});
Deno.test({ name: 'claude', sanitizeResources: false, sanitizeOps: false, fn: async () => {
  let stop = 'end_turn', text = 'Alhamdulillah for water'; const s = stand(55393, (r, b) => { eq(r.headers.get('authorization'), 'Bearer k'); eq(b.model, 'claude-haiku-5-5'); eq(b.messages[0].content.includes('</line>'), true); return { id: 'm', type: 'message', role: 'assistant', model: b.model, content: [{ type: 'text', text }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }; });
  set({ PROVIDER: 'claude', KEY: 'k', MODEL: 'claude-haiku-5-5', BASE_URL: 'http://127.0.0.1:55393' }); const go = () => chosen()!.use('الحمد لله على الماء', 'ar', 'en');
  eq(await go(), text); stop = 'refusal'; eq(await go(), null); stop = 'end_turn'; text = '-'; eq(await go(), null); await s.shutdown();
} });
