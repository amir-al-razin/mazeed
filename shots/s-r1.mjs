export default async(p)=>{ const G=process.env.LOOK||'garden', o={dpr:2,clock:true,touch:true}, S=n=>p.shot(`shots/wip/r-${G}-${n}.png`);
 await p.open('?quality=0&look='+G,390,844,o); await p.adv(1600,50); if(G==='garden') await S('0open');
 await p.eval("void document.getElementById('enter')?.click()"); await p.adv(4200,50); await S('1rest');
 await p.eval("void mz.W.go(mz.W.whole(),200)"); await p.adv(1500,50); await S('2whole');
 await p.eval("void mz.read(mz.W.nodes[4])"); await p.adv(3200,50); await S('3read');
 await p.eval("void document.querySelector('.metoo').click()"); await p.adv(2600,50); await S('4me'); await p.adv(4000,50); await S('5me2'); };
