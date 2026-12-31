// The published build against the hosted project, as a visitor and as the reviewer. Uses only what is on the screen. Removes every line it made, by its own key.
import { readFileSync } from 'node:fs'; import { homedir } from 'node:os'; import { randomBytes } from 'node:crypto'; import { createClient } from '@supabase/supabase-js';
const env = Object.fromEntries(readFileSync('.env.production', 'utf8').split('\n').filter((l) => /^VITE/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const D = 'shots/final/real/live-', ok = (c, t) => console.log(c ? 'ok  ' : 'FAIL', t), wait = (ms) => new Promise((r) => setTimeout(r, ms)), pw = readFileSync(homedir() + '/.config/mazeed/reviewer-password', 'utf8').trim(), phone = { dpr: 2, clock: false, touch: true };
const c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false } }), key = randomBytes(32).toString('hex'), tag = 'alhamdulillah for warm bread, test ' + randomBytes(3).toString('hex');
export default async (p) => {
  const text = (s) => p.eval(`document.querySelector(${JSON.stringify(s)})?.textContent||''`), click = (id) => p.eval(`document.getElementById('${id}').click()`), list = async () => { await click('list'); await wait(600); const t = (await text('#l-items')).replaceAll(tag + ' mine', ''); await p.eval(`document.querySelector('#d-list [data-close]').click()`); return t; };
  try {
    await p.open('', 390, 844, phone); await p.eval(`localStorage.clear()`); await p.open('', 390, 844, phone); await wait(3500); await p.shot(D + '1-opening.png'); await click('enter'); await wait(3000);
    // a visitor writes and shares, on the page
    await p.eval(`document.getElementById('write').click(); var T=document.getElementById('w-text'); T.value=${JSON.stringify(tag + ' mine')}; T.dispatchEvent(new Event('input')); document.querySelector('input[name=who][value=shared]').click()`); await wait(400); await click('w-go'); await wait(12500);
    const n = await text('.cap .note'); ok(/person will read it/.test(n), 'sent and held: ' + n); await p.shot(D + '2-held.png');
    const { error } = await c.rpc('submit_line', { p_text: tag, p_lang: 'en', p_key: key, p_parent: null }); ok(!error, 'someone else shares one ' + (error?.message ?? '')); ok(((await c.from('lines').select('text')).data.every((l) => !l.text.includes(tag))), 'neither can be read by anyone yet');
    // the reviewer, on the page
    const keep = await p.eval(`JSON.stringify({...localStorage})`);
    await p.open('review.html', 390, 844, phone); await wait(800); ok((await text('#items')) === '' || !(await text('#items')).includes(tag), 'the closed door shows no lines');
    const login = (x) => p.eval(`document.getElementById('pw').value=${JSON.stringify(x)}; document.getElementById('door-go').click()`); await login('certainly not the password'); await wait(2000); ok(/not the password/.test(await text('#door-err')), 'a wrong password opens nothing');
    await login(pw); await wait(3000); const items = await text('#items'); ok(items.includes(tag) && items.includes(tag + ' mine'), 'both are waiting for the reviewer'); await p.shot(D + '3-review.png');
    const press = (w, b) => p.eval(`[...[...document.querySelectorAll('#items li')].find(l=>l.querySelector('.said')?.textContent.trim()===${JSON.stringify(w)}).querySelectorAll('button')].find(x=>x.textContent===${JSON.stringify(b)}).click()`); await press(tag, 'Share it'); await wait(2000);
    ok((await c.from('lines').select('*').eq('text', tag)).data.length === 1, 'approved with one tap, now public'); console.log('     a public line holds:', Object.keys((await c.from('lines').select('*').eq('text', tag)).data[0]).join(', '));
    // live, in an open garden: hidden and shared again by the reviewer elsewhere
    const r = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false } }); ok(!(await r.auth.signInWithPassword({ email: 'reviewer@mazeed.invalid', password: pw })).error, 'reviewer on a second device'); const id = (await c.from('lines').select('id').eq('text', tag)).data[0].id;
    await p.open('', 390, 844, phone); await wait(5000); await click('enter'); await wait(2500); ok((await list()).includes(tag), 'the line is in the garden'); const decide = (d) => r.rpc('review_decide', { p_id: id, p_do: d, p_reply: null });
    await decide('hidden'); await wait(4000); ok(!(await list()).includes(tag), 'hidden: it leaves an open garden at once'); await decide('up'); await wait(4000); ok((await list()).includes(tag), 'shared again: it arrives at once'); await p.shot(D + '4-garden.png');
    await p.open('', 1440, 900, { clock: false }); await wait(4000); await p.shot(D + '5-desktop.png');
    for (const u of ['privacy.html', 'terms.html']) { await p.open(u, 390, 844, phone); ok((await text('h1')).length > 3, u + ' opens'); }
    // the author takes their own back, on the page
    await p.open('', 390, 844, phone); await wait(3000); await click('enter'); await wait(2000); await click('own'); await wait(1500); await click('list'); await wait(700); await p.eval(`[...document.querySelectorAll('#l-items button')].find(b=>b.textContent==='Stop sharing').click()`); await wait(2500);
    const { data } = await r.rpc('review_list', { p_show: 'waiting' }).then((x) => x, () => ({})); ok(!JSON.stringify(data ?? '').includes(tag), 'stop sharing removes it from the server');
  } finally { console.log('taken back:', JSON.stringify((await c.rpc('take_back', { p_key: key })).error ?? 'yes')); }
};
