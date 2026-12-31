// Share image and home-screen icon, drawn from the garden itself.
export default async (p) => {
  await p.open('?light=day', 1200, 630); await p.eval("document.querySelector('#enter').click();document.activeElement.blur()"); await p.adv(1000); 
  await p.eval(`document.querySelector('.top').remove();document.querySelector('.bottom').remove();document.body.style.gridTemplateRows='1fr';const m=document.querySelector('main');m.style.padding='26px';
   const d=document.createElement('div');d.className='page';d.style.cssText='width:560px;top:50%;translate:-50% -50%;padding:30px 30px 36px;transition:none';d.innerHTML='<p style="font:500 84px/1.1 var(--serif)">Mazeed <span lang="ar" style="font:400 80px/1 Amiri">مزيد</span></p><p style="font:400 34px/1.25 var(--serif);margin-top:14px">A shared garden of gratitude</p>';document.querySelector('#inset').append(d);mz.scene.resize();document.querySelector('#words').remove()`);
  await p.sleep(300); await p.eval("mz.scene.world.cam=mz.scene.clampCam({x:0,y:20,z:1});mz.scene.clearing={x:mz.scene.w/2-300,y:mz.scene.h/2-150,w:600,h:290};mz.scene.redraw()"); await p.adv(1800); await p.shot('public/preview.jpg');
  await p.eval(`document.body.innerHTML='<div style="position:fixed;inset:0;background:#aac392;display:grid;place-items:center"><img src="/seed.svg" style="height:138px"></div>'`); await p.cdp('Emulation.setDeviceMetricsOverride', { width: 180, height: 180, deviceScaleFactor: 1, mobile: false }); await p.sleep(400); await p.shot('public/icon-180.png');
};
