import { execSync } from 'node:child_process';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const version = (() => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'local'; } })();
/** The pages may only talk to themselves and to the one server they were built for. */
const guard = (url: string): Plugin => ({
  name: 'csp', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'${url ? ` ${url} ${url.replace(/^http/, 'ws')}` : ''}; base-uri 'none'; form-action 'self'` } }],
});
// GitHub Pages serves the site from /mazeed/. Development stays at the root.
export default defineConfig(({ command, isPreview, mode }) => ({
  base: command === 'build' || isPreview ? '/mazeed/' : '/',
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [guard((loadEnv(mode, process.cwd()).VITE_SUPABASE_URL ?? '').replace(/\/$/, ''))],
  build: { rolldownOptions: { input: ['index.html', 'review.html', 'privacy.html', 'terms.html'] } },
}));
