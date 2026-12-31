import { createClient } from '@supabase/supabase-js';
import { chosen } from './providers.ts';

const SITES = /^(https:\/\/amir-al-razin\.github\.io|http:\/\/(localhost|127\.0\.0\.1):\d+)$/, LANGS = ['en', 'ar', 'bn', 'ur', 'tr', 'id', 'ms', 'fr', 'es', 'de'];
const secret = () => { try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default; if (k) return k as string; } catch { /* older projects */ } return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; };
const db = createClient(Deno.env.get('SUPABASE_URL')!, secret(), { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') || '', head = { 'content-type': 'application/json', vary: 'origin', ...(SITES.test(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST' } : {}) };
  const send = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: head });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
  if (req.method !== 'POST') return send({ why: 'bad' }, 405);
  const body = await req.json().catch(() => null), provider = chosen();
  if (body?.check) return send({ on: !!provider });
  if (!provider) return send({ why: 'off' });
  if (!/^[0-9a-f-]{36}$/.test(body?.line ?? '') || !LANGS.includes(body?.to)) return send({ why: 'bad' }, 400);
  // Only a line that is already public can be translated: the words come from the database, not from the request.
  const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'none';
  const { data, error } = await db.rpc('translation_begin', { p_line: body.line, p_lang: body.to, p_ip: ip, p_month_limit: Number(Deno.env.get('TRANSLATE_MONTHLY_CHARACTERS') || 350000) });
  if (error) { console.error('translation_begin', error.code); return send({ why: 'later' }); }
  if (data.done) return send({ text: data.done });
  if (data.why) return send({ why: data.why });
  try {
    const text = await provider.use(data.text, data.lang, body.to); if (!text) return send({ why: 'later' });
    const saved = await db.rpc('translation_save', { p_line: body.line, p_lang: body.to, p_text: text, p_provider: provider.name }); if (saved.error) console.error('translation_save', saved.error.code);
    return send({ text });
  } catch (e) { console.error('translate', provider.name, e instanceof Error ? e.message.slice(0, 120) : 'failed'); return send({ why: 'later' }); }
});
