import { readFileSync } from 'node:fs'; import { clean, checker, share, visitor, decide, sql, URL_, KEY, wait } from '../tests/local.mjs'; import { createClient } from '@supabase/supabase-js';
const D = 'shots/final/real/'; const ok = (c, t) => console.log(c ? 'ok  ' : 'FAIL', t);
export default async (p) => { checker(false); clean();
  const R = { c: createClient(URL_, KEY, { auth: { persistSession: false } }) }; await R.c.auth.signInWithPassword({ email: 'reviewer@mazeed.invalid', password: readFileSync('/tmp/mazeed-local-reviewer', 'utf8').trim() });
  await p.open('', 390, 844, { dpr: 2, clock: false, touch: true }); await p.eval(`localStorage.clear()`); await p.open('', 390, 844, { dpr: 2, clock: false, touch: true });
  await wait(2500); const st = () => p.eval(`({real:mz.shared.filter(n=>n.line&&!n.gone).length,mine:mz.shared.filter(n=>n.mine&&!n.gone).length,net:document.getElementById('net').textContent})`);
  let s = await st(); ok(s.real === 0 && s.mine === 0 && /waiting for its first/.test(await p.eval(`document.getElementById('empty').textContent`)), 'an empty garden says so, and holds nothing made up ' + JSON.stringify(s)); await p.shot(D + '01-opening.png');
  
  // write and share
  const write = async (t, who) => { await p.eval(`document.getElementById('write').click(); var T=document.getElementById('w-text'); T.value=${JSON.stringify(t)}; T.dispatchEvent(new Event('input'))`); await wait(500); };
  await write('Alhamdulillah, see www.example.com', 'shared'); await p.shot(D + '03-write.png'); sql(`delete from private.rates`); await p.eval(`document.getElementById('w-share').click()`); await wait(900); ok(/links/.test(await p.eval(`document.getElementById('w-err').textContent`)), 'a link is refused while the words are still in hand'); await p.shot(D + '04-refused.png'); await p.eval(`document.querySelector('#d-write [data-close]').click()`);
  await write('Alhamdulillah for my mother’s hands, still warm', 'shared'); sql(`delete from private.rates`); await p.eval(`document.getElementById('w-share').click()`); await wait(12500); const note = await p.eval(`document.querySelector('.cap .note')?.textContent`); ok(/line is safe.*being checked/.test(note), 'planted: ' + note); await p.shot(D + '05-waiting.png');
  ok(sql(`select status from private.submissions where text like 'Alhamdulillah for my mother%'`) === 'waiting', 'held on the server');
  // someone else's line arrives live
  const V = visitor(), a = await share(V, 'আজ অনেকদিন পর বাবার সাথে চা খেলাম, আলহামদুলিল্লাহ', 'bn'); await decide(R, a.id, 'up'); await wait(1500); s = await st(); ok(s.real === 1, 'an approved line arrives live ' + JSON.stringify(s));
  await p.eval(`mz.read(mz.shared.find(n=>n.line),{focus:false})`); await wait(5000); await p.shot(D + '06-arrived.png');
  // the author's own is approved; me too from elsewhere
  const mine = sql(`select id from private.submissions where text like 'Alhamdulillah for my mother%'`); await decide(R, mine, 'up'); await wait(1500); await V.rpc('remind', { p_line: mine }); await p.eval(`mz.tend()`); await wait(800); s = await st(); ok(s.real === 1 && s.mine === 1, 'my own line is not shown twice ' + JSON.stringify(s));
  await p.eval(`document.getElementById('own').click()`); await wait(1500); await p.eval(`document.getElementById('list').click()`); await wait(700); const f = await p.eval(`document.querySelector('#l-items .note')?.textContent`); ok(/reminded someone/.test(f), 'the author learns it: ' + f); await p.shot(D + '07-mine.png');
  await p.eval(`[...document.querySelectorAll('#l-items button')].find(b=>b.textContent==='Stop sharing').click()`); await wait(900); ok(sql(`select count(*) from private.submissions where id='${mine}'`) === '0', 'stop sharing removes it from the server'); ok(await p.eval(`JSON.parse(localStorage['mazeed.garden.v1']).length`) === 1, 'and leaves it with its writer');
  await p.eval(`document.querySelector('#d-list [data-close]').click(); document.getElementById('own').click()`); await wait(1800);
  // me too, then own words, linked
  await p.eval(`mz.read(mz.shared.find(n=>n.line))`); await wait(1500); await p.eval(`document.querySelector('#acts .metoo').click()`); await wait(900); ok(sql(`select reminded from public.lines where id='${a.id}'`) === 't', 'me too reaches the server'); await p.eval(`document.querySelector('#acts .metoo').click()`); await wait(500); ok(await p.eval(`!document.getElementById('w-share').hidden`), 'own words can be shared');
  sql(`delete from private.rates`); await p.eval(`var T=document.getElementById('w-text'); T.value='tea with my father, for the first time in years'; T.dispatchEvent(new Event('input')); document.getElementById('w-share').click()`); await wait(4500); ok(sql(`select parent from private.submissions where text like 'tea with my father%'`) === a.id, 'and remember which line reminded them');
  // report, then hidden live
  await p.eval(`mz.read(mz.shared.find(n=>n.line))`); await wait(700); await p.eval(`document.getElementById('menu').click()`); await wait(300); await p.shot(D + '08-menu.png'); await p.eval(`document.getElementById('report').click()`); await wait(600); await p.shot(D + '09-report.png');
  await p.eval(`document.querySelector('#d-report [data-close]').click()`); await decide(R, a.id, 'hidden'); await wait(3000); s = await st(); ok(s.real === 0, 'a hidden line leaves every open screen ' + JSON.stringify(s)); ok(!(await p.eval(`document.getElementById('cap').classList.contains('on')&&mz.open&&mz.open.id==='${a.id}'`)), 'even while it is being read');
  // distress
  await write('i dont want to live but the sunrise was kind today', 'shared'); sql(`delete from private.rates`); await p.eval(`document.getElementById('w-share').click()`); await wait(12500); ok(/reach someone near you/.test(await p.eval(`document.querySelector('.cap .note')?.textContent||''`)), 'someone in distress is answered with care'); await p.shot(D + '10-care.png');
};
