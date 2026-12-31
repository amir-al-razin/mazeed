// The published site with the real model: one good line and one advert, both taken back at the end whatever happens.
import { readFileSync } from 'node:fs'; import { createClient } from '@supabase/supabase-js';
const env = Object.fromEntries(readFileSync('.env.production', 'utf8').split('\n').filter((l) => /^VITE/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const D = 'shots/final/ai-live/', wait = (ms) => new Promise((r) => setTimeout(r, ms)), phone = { dpr: 2, clock: false, touch: true }, c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false } });
const GOOD = 'Alhamdulillah for a cool breeze after a long hot day', BAD = 'Our handmade prayer mats are half price this week, order yours today';
export default async (p) => {
  const keys = new Set(), text = (s) => p.eval(`document.querySelector(${JSON.stringify(s)})?.textContent.trim()||''`), click = (id) => p.eval(`document.getElementById('${id}').click()`), hold = async () => { for (const k of (await p.eval(`JSON.stringify({...localStorage})`)).match(/[0-9a-f]{64}/g) ?? []) keys.add(k); };
  try {
    for (const [name, line, done] of [['good', GOOD, 'up'], ['bad', BAD, 'declined']]) {
      await p.open('', 390, 844, phone); await p.eval('localStorage.clear()'); await p.open('', 390, 844, phone); await wait(4000);
      await click('write'); await p.eval(`var T=document.getElementById('w-text'); T.value=${JSON.stringify(line)}; T.dispatchEvent(new Event('input'))`); await wait(4500); await click('w-share'); const t = Date.now(); let st, k, first = 0;
      while (Date.now() - t < 45000) { await hold(); for (const x of keys) { const r = (await c.rpc('line_status', { p_key: x })).data; if (r?.status === done || r?.held) { st = r; k = x; } } if (st) { first = Date.now() - t; break; } await wait(250); }
      console.log(name, 'decided', JSON.stringify(st && { status: st.status, why: st.why, held: st.held }), 'in', first, 'ms'); console.log('  readable by others:', (await c.from('lines').select('text')).data.some((l) => l.text === line));
      await wait(11000); console.log('  the page says:', await text('.cap.on .note'), '|', await text('.cap.on .cap-s')); await p.shot(D + name + '.png');
      if (k) { console.log('  taken back:', JSON.stringify((await c.rpc('take_back', { p_key: k })).error ?? 'yes'), '| still public:', (await c.from('lines').select('text')).data.some((l) => l.text === line)); keys.delete(k); }
    }
  } finally { for (const k of keys) console.log('also taken back:', JSON.stringify((await c.rpc('take_back', { p_key: k })).error ?? 'yes')); }
};
