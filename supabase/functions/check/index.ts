import { createClient } from '@supabase/supabase-js';
import { judge, settings } from './judge.ts';

// Woken by the database when a line is shared, and every minute while any are due. It takes no words and gives none back,
// so it needs no password: waking it early only makes it do its work early.
const secret = () => { try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default; if (k) return k as string; } catch { /* older projects */ } return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; };
const db = createClient(Deno.env.get('SUPABASE_URL')!, secret(), { auth: { persistSession: false, autoRefreshToken: false } });
const send = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const number = (k: string, d: number) => { const n = Number(Deno.env.get(k)); return Number.isFinite(n) && n > 0 ? n : d; };
interface Item { id: string; text: string; lang: string; redo: number; again: boolean }

Deno.serve(async (req) => {
  if (req.method !== 'POST') return send({ why: 'bad' }, 405);
  const s = settings(), body = await req.json().catch(() => null), first = /^[0-9a-f-]{36}$/.test(body?.first ?? '') ? body.first : null;
  const note = async (state: string) => { const { error } = await db.rpc('check_note', { p_state: state }); if (error) console.error('check_note', error.code); };
  // No key yet: nothing is taken, nothing is counted, and every line keeps its place.
  if (!s.key || !s.models.length) { await note('off'); return send({ on: false }); }
  const { data, error } = await db.rpc('check_claim', { p_first: first, p_max: 6, p_calls: number('CHECK_DAILY_CALLS', 1500), p_cost: number('CHECK_DAILY_DOLLARS', 0.5) });
  if (error) { console.error('check_claim', error.code); return send({ why: 'later' }, 503); }
  const items = data.items as Item[]; if (!items.length) return send({ on: true, done: 0 });
  const found = await Promise.all(items.map(async (i) => {
    const f = await judge(i.text, s), r = await db.rpc('check_save', { p_id: i.id, p_redo: i.redo, p_verdict: f.verdict, p_why: f.why, p_calls: f.calls, p_cost: f.cost });
    if (r.error) console.error('check_save', r.error.code); if (f.trouble) console.error('judge', f.trouble); return f;
  }));
  // For the review page: is it working, and if not, why.
  const ok = found.some((f) => f.verdict !== 'down' && f.verdict !== 'bad'); await note(ok ? 'on' : found.find((f) => f.trouble)?.trouble ?? 'unreachable');
  return send({ on: true, done: found.filter((f) => f.verdict !== 'down' && f.verdict !== 'bad').length });
});
