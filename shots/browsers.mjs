// Several real, separate browsers at once, for seeing what one person's line does on another's screen.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs'; import { tmpdir, homedir } from 'node:os'; import { join } from 'node:path';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Now and then a browser does not come up properly. Then it is started once more, instead of waiting for ever. */
export async function browser(port, o = {}) { for (let i = 0; ; i++) { const made = []; try { return await Promise.race([launch(port + i * 100, o, made), wait(15000).then(() => { throw new Error('the browser did not start'); })]); } catch (e) { made[0]?.kill(); if (i) throw e; console.log('     (a browser was started again)'); } } }
async function launch(port, { w = 390, h = 844, dpr = 2 }, made) {
  const root = join(homedir(), '.cache/ms-playwright'), dir = readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell')).sort().pop(), sub = readdirSync(join(root, dir)).find((d) => d.startsWith('chrome')), bin = join(root, dir, sub, readdirSync(join(root, dir, sub)).find((f) => /^(chrome-)?headless.shell$/.test(f)));
  const prof = mkdtempSync(join(tmpdir(), 'mz-')), proc = spawn(bin, [`--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-sandbox', '--hide-scrollbars', '--force-color-profile=srgb', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', 'about:blank'], { stdio: 'ignore' });
  made.push(proc); let page; for (let i = 0; i < 80 && !page; i++) { await wait(150); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ } }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const q = new Map(), frames = [], problems = [], requests = [], sockets = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data), p = d.params; if (d.id) { const x = q.get(d.id); q.delete(d.id); d.error ? x.no(new Error(d.error.message)) : x.ok(d.result); return; }
    if (d.method === 'Network.webSocketFrameReceived') frames.push({ at: Date.now(), text: p.response.payloadData, bin: p.response.opcode === 2 }); if (d.method === 'Network.webSocketCreated') sockets.push({ at: Date.now(), open: true, url: p.url, id: p.requestId }); if (d.method === 'Network.webSocketClosed') { const s = sockets.find((x) => x.id === p.requestId); if (s) s.open = false; }
    if (d.method === 'Network.requestWillBeSent') requests.push({ at: Date.now(), url: p.request.url }); if (d.method === 'Runtime.exceptionThrown') problems.push(p.exceptionDetails.exception?.description?.slice(0, 300)); };
  const cdp = (method, params = {}) => new Promise((ok, no) => { const n = ++id, t = setTimeout(() => { q.delete(n); no(new Error(`no answer from the browser on ${port} to ${method} ${(params.expression ?? params.url ?? '').slice(0, 80)}`)); }, 20000); q.set(n, { ok: (x) => { clearTimeout(t); ok(x); }, no: (x) => { clearTimeout(t); no(x); } }); ws.send(JSON.stringify({ id: n, method, params })); });
  await cdp('Network.enable'); await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: w < 600 });
  const ev = async (js) => { const r = await cdp('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval'); return r.result.value; };
  return { cdp, eval: ev, frames, problems, requests, sockets,
    async open(url) { await cdp('Page.navigate', { url }); for (let i = 0; i < 100; i++) { await wait(100); try { if (await ev(`location.href.startsWith('http')&&document.readyState==='complete'`)) return; } catch { /* loading */ } } throw new Error('page did not load'); },
    async shot(path) { const r = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(path, Buffer.from(r.data, 'base64')); },
    /** Wait until an expression is true. Returns how long after `since` that was, or null. */
    async until(js, ms = 20000, since = Date.now()) { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(js).catch(() => false)) return Date.now() - since; await wait(40); } return null; },
    async close() { ws.close(); proc.kill(); await wait(200); rmSync(prof, { recursive: true, force: true }); } };
}
