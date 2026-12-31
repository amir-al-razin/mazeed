// Phone check of a deployed copy: BASE=https://…/mazeed/ node shots/drive.mjs shots/s-live.mjs
const O = 'shots/wip/live-';
export default async (p) => {
  const say = async (n, js) => console.log(n + ':', await p.eval(js)), click = (s) => p.eval(`(e=>{if(!e)throw new Error('missing ${s}');e.click()})(document.querySelector('${s}'))`);
  await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true }); await p.cdp('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36' });
  const tap = async (x, y) => { await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.sleep(120); };
  const at = (s) => p.eval(`(r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector('${s}').getBoundingClientRect())`);
  const O2 = { dpr: 2, clock: false, touch: true }; await p.open('?light=day', 390, 844, O2); await p.sleep(1500); await p.shot(O + 'open.png');
  await say('title', 'document.title'); await tap(...(await at('#enter'))); await p.sleep(4500); await say('sample note', "document.querySelector('#caption').textContent"); await p.shot(O + 'garden.png');
  // find a line that has a translation
  for (let i = 0; i < 25 && !(await p.eval("!!document.querySelector('.word:not(.out) .said.tappable')")); i++) await p.sleep(1000);
  await tap(...(await at('.word:not(.out) .said.tappable'))); await say('translation', "document.querySelector('.word .tr:not([hidden])')?.innerText.replace(/\\n+/g,' / ')"); await p.sleep(200);
  await p.eval("document.querySelector('.word .tr:not([hidden])').closest('.word').querySelector('.metoo').id='mt'"); await tap(...(await at('#mt'))); await p.sleep(3500); await say('me too', "document.querySelector('#said').textContent+' | saved '+JSON.parse(localStorage['mazeed.garden.v1']).length"); await p.shot(O + 'metoo.png');
  await tap(...(await at('#write'))); await p.sleep(500); await p.cdp('Input.insertText', { text: 'the call this morning' });
  // an on-screen keyboard covers the lower 330px without resizing the page
  await p.eval("(()=>{const v=visualViewport;Object.defineProperty(v,'height',{value:innerHeight-330,configurable:true});v.dispatchEvent(new Event('resize'))})()"); await p.sleep(300); await p.shot(O + 'keyboard.png');
  await say('sheet above keyboard', "(()=>{const d=document.querySelector('#d-write').getBoundingClientRect(),t=document.querySelector('#w-text').getBoundingClientRect(),b=document.querySelector('#w-go').getBoundingClientRect(),k=innerHeight-330;return JSON.stringify({top:d.top|0,bottom:d.bottom|0,keyboardAt:k,textVisible:t.top>=d.top&&t.bottom<b.top,buttonVisible:b.bottom<=k})})()");
  await p.eval("document.querySelector('input[value=shared]').click()"); await say('share note', "document.querySelector('#w-note').textContent"); await p.eval("document.querySelector('input[value=private]').click()"); await say('private note', "document.querySelector('#w-note').textContent");
  await tap(...(await at('#w-go'))); await p.eval("delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'))"); await p.sleep(11500); await p.shot(O + 'planted.png'); await say('planted', "document.querySelector('.word:not(.out) .said')?.textContent+' | '+document.querySelector('#notice').textContent");
  await p.open('?light=day', 390, 844, O2); await p.sleep(800); await click('#tab-mine'); await p.sleep(2200); await p.shot(O + 'mine.png'); await say('after reload', "JSON.parse(localStorage['mazeed.garden.v1']).map(e=>e.text).join(' | ')+' ; '+document.querySelector('#caption').textContent");
  await say('fonts used', "[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family).filter((f,i,a)=>a.indexOf(f)===i).join(', ')");
  // the whole page shrinking, as some browsers do
  await p.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 430, deviceScaleFactor: 2, mobile: true }); await click('#write'); await p.sleep(500); await p.shot(O + 'shrunk.png'); await say('shrunk', "(r=>r.bottom<=innerHeight&&r.top>0)(document.querySelector('#w-go').getBoundingClientRect())");
  console.log('requests', p.net.length, 'bad', p.net.filter(([s]) => s >= 400));
};
