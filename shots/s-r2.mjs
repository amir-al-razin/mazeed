export default async(p)=>{ const L=process.env.LOOK, o={dpr:2,clock:true,touch:true}, S=n=>p.shot(`shots/wip/r-${L}-${n}.png`), A=ms=>p.adv(ms,50);
 const quick=`const s=document.createElement('style');s.textContent='.opening{transition:none!important}';document.head.append(s);`;
 if(L==='carry'){ await p.open('?quality=0&look=garden',390,844,o); await p.eval(quick); await A(600); await p.eval("void document.getElementById('enter')?.click()"); await A(9500); await S(1); await A(5000); await S(2); await A(7000); await S(3); await p.eval("void document.getElementById('turn').click()"); await A(1000); await S(4); await A(700); await S(5); await A(1500); await S(6);}
 if(L==='write'){ await p.open('?quality=0&look='+(process.env.K||'garden'),390,844,o); await p.eval(quick); await A(300); await p.eval("void document.getElementById('enter')?.click()"); await A(3200);
  await p.eval("void document.getElementById('write').click()"); await A(500); await p.eval("(()=>{const t=document.getElementById('w-text');t.value='Alhamdulillah for my mother calling twice, only to ask if I had eaten';t.dispatchEvent(new Event('input'))})()"); await A(100); await S(1);
  await p.eval("void document.getElementById('w-form').requestSubmit()"); await A(1300); await S(2); await A(1500); await S(3); await A(700); await S(4); await A(2200); await S(5); await A(4000); await S(6); }
 if(L==='mine'){ await p.open('?quality=0&garden=120&look=garden',390,844,o); await A(3500); await S(1); await p.eval("void document.getElementById('turn').click()"); await A(3000); await S(2);
  await p.eval("(()=>{const n=[...mz.W.nodes].filter(n=>n.lang==='ur').sort((a,b)=>b.text.length-a.text.length)[0];mz.read(n)})()"); await A(2500); await S(3); await p.eval("void document.querySelector('.cap .acts .quiet').click()"); await A(500); await S(4);
  await p.eval("(()=>{const n=[...mz.W.nodes].filter(n=>n.lang==='bn').sort((a,b)=>b.text.length-a.text.length)[0];mz.read(n)})()"); await A(300); await p.eval("void document.getElementById('turn').click()"); await A(3000); await S(5);
  await p.open('?quality=0&garden=empty&look=garden',390,844,o); await A(2500); await S(6);}
};
