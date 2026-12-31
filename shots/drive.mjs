// Deterministic screenshots: node shots/drive.mjs <scenario.mjs> . The page clock only moves when a scenario advances it.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs'; import { tmpdir, homedir } from 'node:os'; import { join, resolve } from 'node:path';
const root = join(homedir(), '.cache/ms-playwright'), dir = readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell')).sort().pop();
const sub = readdirSync(join(root, dir)).find((d) => d.startsWith('chrome')), bin = join(root, dir, sub, readdirSync(join(root, dir, sub)).find((f) => /^(chrome-)?headless.shell$/.test(f)));
const prof = mkdtempSync(join(tmpdir(), 'mz-')), port = 9300 + (process.pid % 500);
const proc = spawn(bin, [`--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-sandbox', '--hide-scrollbars', '--force-color-profile=srgb', ...(process.env.GPU ? ['--enable-gpu','--ignore-gpu-blocklist','--enable-gpu-rasterization','--use-angle='+process.env.GPU] : []), 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page; for (let i = 0; i < 60 && !page; i++) { await sleep(150); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = new Map(), waiters = {}; export const problems = [], net = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.no(new Error(d.error.message)) : w.ok(d.result); } else { if (d.method === 'Network.responseReceived') { net.push([d.params.response.status, d.params.response.url]); } if (d.method === 'Network.loadingFailed' && !d.params.canceled) problems.push('failed ' + d.params.errorText); if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails.exception?.description?.slice(0, 400)); if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') problems.push(JSON.stringify(d.params.args.map((a) => a.value)).slice(0, 300)); waiters[d.method]?.(); } };
const cdp = (method, params = {}) => new Promise((ok, no) => { const n = ++id; wait.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params })); });
await cdp('Network.enable'); await cdp('Page.enable'); await cdp('Runtime.enable');
const CLOCK = `(()=>{let now=1000,q=[],tm=new Map(),n=1;const real=window.setTimeout.bind(window);performance.now=()=>now;window.requestAnimationFrame=f=>{q.push(f);return q.length};window.setTimeout=(f,ms=0,...a)=>{tm.set(++n,{at:now+ms,f:()=>f(...a)});return n};window.clearTimeout=i=>tm.delete(i);window.setInterval=()=>0;
window.__adv=async ms=>{const end=now+ms;while(now<end){now=Math.min(end,now+(window.__step||33));for(const [k,t] of [...tm])if(t.at<=now){tm.delete(k);t.f()}const r=q;q=[];for(const f of r)f(now);await new Promise(r=>real(r,0))}}; window.__real=real;})()`;
export const p = {
  async open(url, w, h, { dpr = 1, reduced = false, clock = true, touch = false } = {}) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: touch });
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
    if (this.s) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.s }); this.s = clock ? (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK })).identifier : null;
    await cdp('Page.navigate', { url: (process.env.BASE || 'http://localhost:5199/') + url });
    for (let i = 0; i < 80; i++) { await sleep(60); try { if (await this.eval(`location.href.startsWith('http')&&document.readyState==='complete'&&(!!window.mz||location.port!=='5199'||/\\.html$/.test(location.pathname))&&document.fonts.ready.then(()=>true)`)) return; } catch {} }
    throw new Error('page did not load');
  },
  async eval(js) { const r = await cdp('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval'); return r.result.value; },
  adv(ms, step = 33) { return this.eval(`window.__step=${step};__adv(${ms})`); },
  async shot(path, clip) { const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); if (/jpg$/.test(path)) { const j = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 84 }); writeFileSync(path, Buffer.from(j.data, 'base64')); return path; } writeFileSync(path, Buffer.from(r.data, 'base64')); return path; },
  cdp, sleep, net,
};
const run = async () => (await import(resolve(process.argv[2]))).default(p);
// The dev server may reload the page once right after an edit: start again rather than leave old pictures behind.
for (let i = 0; i < 3; i++) { try { await run(); break; } catch (e) { console.log('SCENARIO', e.message, i < 2 && /navigated|not load|context/i.test(e.message) ? '(again)' : ''); if (!/navigated|not load|context/i.test(e.message)) break; await sleep(700); } }
if (problems.length) console.log('PAGE ERRORS', problems); ws.close(); proc.kill(); await sleep(200); rmSync(prof, { recursive: true, force: true }); process.exit(0);
