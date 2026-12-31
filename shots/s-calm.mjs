// Ten seconds in, as a tired person would see it. LOOK=garden|sky, W/H, Q=extra query
export default async(p)=>{ const L=process.env.LOOK, w=+(process.env.VW||390), h=+(process.env.VH||844), q=process.env.Q||'', tag=process.env.TAG||L;
 await p.open(`?quality=0&look=${L}${q}`,w,h,{dpr:w>700?1:2,clock:true,touch:w<700}); await p.adv(300,50); if(!q.includes('garden=')) await p.eval("void document.getElementById('enter')?.click()"); await p.adv(2400,60); await p.sleep(900); await p.shot(`shots/wip/r-${tag}-1.png`);
 await p.adv(20000-1200,60); await p.sleep(2600); await p.shot(`shots/wip/r-${tag}-2.png`); };
