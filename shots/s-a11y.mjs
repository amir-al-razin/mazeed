import { readFileSync } from 'node:fs'; const axe=readFileSync('/tmp/mz-axe/node_modules/axe-core/axe.min.js','utf8'); const O='shots/wip/';
export default async (p)=>{
 const scan=async(n)=>{await p.eval(axe+';1');const r=await p.eval("axe.run(document,{resultTypes:['violations']}).then(r=>r.violations.map(v=>v.id+' ['+v.impact+'] '+v.nodes.slice(0,3).map(n=>n.target+' '+(n.any[0]?.message||'').slice(0,140)).join(' | ')))");console.log('AXE',n,r.length?r:'clean')};
 for (const l of ['day','dawn','dusk','night']) { await p.open('?light='+l,390,844,{clock:false}); await p.sleep(700); await scan(l+' opening'); await p.eval("document.querySelector('#enter').click()"); await p.sleep(l==='day'?4500:900); if(l==='day') await scan('garden with words'); }
 for (const d of ['list','about','light','write']) { await p.eval(`document.querySelector('#${d}').click()`); await p.sleep(500); await scan(d); if(d!=='write') await p.shot(O+`d-${d}.png`); await p.eval("document.querySelector('dialog[open]').close()"); }
};
