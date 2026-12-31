// The published build against the hosted project, as a visitor. Shares one line, sees it is safe and held, then takes it back on the page. Nothing is approved, so nobody else ever sees it.
import { readFileSync } from 'node:fs'; import { randomBytes } from 'node:crypto'; import { createClient } from '@supabase/supabase-js';
const env = Object.fromEntries(readFileSync('.env.production', 'utf8').split('\n').filter((l) => /^VITE/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const D = 'shots/final/popups/', ok = (c, t) => console.log(c ? 'ok  ' : 'FAIL', t), wait = (ms) => new Promise((r) => setTimeout(r, ms)), phone = { dpr: 2, clock: false, touch: true };
const c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false } }), tag = 'Alhamdulillah for warm bread, a test ' + randomBytes(3).toString('hex');
export default async (p) => {
  const text = (s) => p.eval(`document.querySelector(${JSON.stringify(s)})?.textContent.trim()||''`), click = (id) => p.eval(`document.getElementById('${id}').click()`), keys = () => p.eval(`JSON.stringify({...localStorage})`); let kept = '{}';
  try {
    await p.open('', 1440, 900, { clock: false }); await wait(5000); await p.shot(D + 'live-desktop.png'); await p.open('', 390, 844, phone); await p.eval('localStorage.clear()'); await p.open('', 390, 844, phone); await wait(5000); await p.shot(D + 'live-phone.png'); console.log('     says:', await text('#lede'), '|', await text('#empty'));
    ok(!(await p.eval(`document.body.innerText`)).match(/starter|example line/i), 'no starter lines or mention');
    await click('write'); await p.eval(`var T=document.getElementById('w-text'); T.value=${JSON.stringify(tag)}; T.dispatchEvent(new Event('input')); document.querySelector('input[name=who][value=shared]').click()`); await wait(400); await click('w-go'); await wait(12500); kept = await keys();
    const n = await text('.cap.on .note'); ok(/safe/.test(n), 'after sharing: ' + n); await p.shot(D + 'live-shared.png'); ok(!(await c.from('lines').select('text')).data.some((l) => l.text === tag), 'nobody else can read it yet');
    await click('close'); await wait(1500); await click('own'); await wait(3500); await p.shot(D + 'live-mine.png'); await click('list'); await wait(700); ok((await text('#l-items')).includes(tag), 'it is in Mine'); await p.eval(`[...document.querySelectorAll('#l-items button')].find(b=>b.textContent==='Stop sharing').click()`); await wait(3000); console.log('     then:', await text('#l-items'));
    for (const u of ['privacy.html', 'terms.html']) { await p.open(u, 390, 844, phone); ok((await text('h1')).length > 3 && !/starter/i.test(await text('body')), u); }
  } finally { for (const k of new Set(kept.match(/[0-9a-f]{64}/g) ?? [])) console.log('taken back:', JSON.stringify((await c.rpc('take_back', { p_key: k })).error ?? 'yes')); }
};
