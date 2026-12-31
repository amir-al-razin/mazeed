import { readFileSync } from 'node:fs'; import { homedir } from 'node:os'; import { randomBytes } from 'node:crypto'; import { createClient } from '@supabase/supabase-js';
const env = Object.fromEntries(readFileSync('.env.production', 'utf8').split('\n').filter((l) => /^VITE/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false } }), c = mk(), l = mk(), r = mk(), key = randomBytes(32).toString('hex'), tag = 'alhamdulillah for warm bread, test ' + randomBytes(3).toString('hex');
export default async (p) => {
  const frames = []; try {
    await r.auth.signInWithPassword({ email: 'reviewer@mazeed.invalid', password: readFileSync(homedir() + '/.config/mazeed/reviewer-password', 'utf8').trim() });
    const s = (await c.rpc('submit_line', { p_text: tag, p_lang: 'en', p_key: key, p_parent: null })).data; await r.rpc('review_decide', { p_id: s.id, p_do: 'up', p_reply: null });
    const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1) + 's'; l.channel('garden', { config: { private: true } }).on('broadcast', { event: '*' }, (m) => console.log(T(), 'plain client got', m.event)).subscribe((st, e) => console.log(T(), 'plain client', st, e?.message ?? ''));
    await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__f=[];const W=WebSocket;window.WebSocket=class extends W{constructor(...a){super(...a);__f.push('open '+String(a[0]).split('?')[0]);this.addEventListener('message',m=>__f.push(performance.now()|0,typeof m.data==='string'?m.data.slice(0,160):'binary'));this.addEventListener('close',e=>__f.push('close '+e.code+e.reason))}}` });
    await p.open('', 390, 844, { dpr: 1, clock: false }); await wait(4000); await p.eval(`document.getElementById('enter')?.click()`); await wait(4000);
    const has = async () => { await p.eval(`document.getElementById('list').click()`); await wait(200); const h = await p.eval(`document.getElementById('l-items').textContent.includes(${JSON.stringify(tag)})`); await p.eval(`document.querySelector('#d-list [data-close]').click()`); return h; };
    for (const d of ['hidden', 'up', 'hidden']) { const { data, error } = await r.rpc('review_decide', { p_id: s.id, p_do: d, p_reply: null }); console.log(T(), d, JSON.stringify(data ?? error)); for (let i = 0; i < 4; i++) { await wait(1500); console.log('   ', T(), 'in the garden:', await has(), 'public:', (await c.from('lines').select('id').eq('id', s.id)).data.length); } }
    console.log((await p.eval(`__f.join('\\n')`)));
  } finally { await c.rpc('take_back', { p_key: key }); }
};
