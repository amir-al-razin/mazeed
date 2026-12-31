// Shared by the tests. Reads the local stack's keys when the tests run, and refuses anything that is not on this computer.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
const run_ = (cmd, args, input) => execFileSync(cmd, args, { encoding: 'utf8', stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], input });
/** MAZEED_HOSTED=<project ref> checks a hosted project instead, and only while it is still empty: the tests clear what they made. */
export const HOSTED = process.env.MAZEED_HOSTED || '';
const keys = HOSTED && JSON.parse(run_('npx', ['supabase', 'projects', 'api-keys', `--remote=${HOSTED}`, '--reveal', '-o', 'json'])), key = (t) => (Array.isArray(keys) ? keys : keys.keys).find((k) => k.type === t && k.name === 'default').api_key;
const s = HOSTED ? { API_URL: `https://${HOSTED}.supabase.co`, PUBLISHABLE_KEY: key('publishable'), SECRET_KEY: key('secret') } : JSON.parse(run_('npx', ['supabase', 'status', '-o', 'json']));
export const URL_ = s.API_URL, KEY = s.PUBLISHABLE_KEY, SECRET = s.SECRET_KEY;
if (!HOSTED && !/^http:\/\/(127\.0\.0\.1|localhost):55321/.test(URL_)) throw new Error('These tests only run against the local Mazeed stack');
const remote = (q, write) => JSON.parse(run_('npx', ['supabase', 'db', 'query', `--remote=${HOSTED}`, '-o', 'json', write ? '--yes' : '--read-only', q]));
const rows = (d) => (Array.isArray(d) ? d : d.rows ?? d.results ?? []);
/** Answers the way psql -qAt does. */
export const sql = (q) => (HOSTED ? rows(remote(q, !/^\s*select/i.test(q))).map((r) => Object.values(r).map((v) => (v === null ? '' : v === true ? 't' : v === false ? 'f' : typeof v === 'object' ? JSON.stringify(v) : v)).join('|')).join('\n') : run_('docker', ['exec', '-i', 'supabase_db_mazeed', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], q).trim());
if (HOSTED && sql('select (select count(*) from private.submissions) + (select count(*) from auth.users) as n') !== '0') throw new Error('This project already holds real things. The tests will not touch it.');
let ip = 0; const run = randomBytes(2);
// On a hosted project Cloudflare sets this header itself and refuses anyone who sends their own, so there every visitor here is one place.
/** Each visitor comes from a different address, as in life. */
export const visitor = (addr = `10.${run[0]}.${run[1]}.${++ip}`, agent = '') => { const c = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: HOSTED ? {} : { 'cf-connecting-ip': addr, ...(agent ? { 'user-agent': agent } : {}) } } }); return c; };
export const admin = createClient(URL_, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
export const secret = () => randomBytes(32).toString('hex');
export async function person(reviewer = false) {
  const email = `t${randomBytes(6).toString('hex')}@test.invalid`, password = secret(), { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true }); if (error) throw error;
  if (reviewer) sql(`insert into private.reviewers values ('${data.user.id}')`);
  const c = visitor(), r = await c.auth.signInWithPassword({ email, password }); if (r.error) throw r.error; return { c, id: data.user.id, email, password };
}
/** Signed notes of having begun to write a minute ago, so that tests need not sit and wait. */
let marks = []; const mark = () => { if (!marks.length) { sql(`select private.scrambled('begin','')`); marks = sql(`select private.write_mark((extract(epoch from now() - interval '1 minute') * 1e6)::bigint + i, current_date) from generate_series(${Math.floor(Math.random() * 1e6)}, ${Math.floor(Math.random() * 1e6)} + 1000000, 9973) i limit 60`).split('\n'); } return marks.pop(); };
/** Share as this very visitor: limits count. */
export const shareAs = async (c, text, o = {}) => { const key = o.key ?? secret(), { data, error } = await c.rpc('submit_line', { p_text: text, p_lang: o.lang ?? 'en', p_key: key, p_parent: o.parent ?? null, p_begun: o.begun ?? mark(), p_device: o.device === undefined ? secret().slice(0, 32) : o.device, p_name: o.name ?? '' }); if (error) throw error; return { ...data, key }; };
/** Share as somebody new each time. */
export const share = (_, text, lang = 'en', parent = null, key = secret()) => shareAs(visitor(), text, { lang, parent, key });
/** Whether the database may wake the checker. Off, lines simply wait, as they do before there is a key. */
export const checker = (on) => sql(on ? `insert into private.settings values ('check_url','http://supabase_kong_mazeed:8000/functions/v1/check') on conflict (name) do update set value = excluded.value` : `delete from private.settings where name = 'check_url'`);
export const decide = async (r, id, what, reply = null) => { const { data, error } = await r.c.rpc('review_decide', { p_id: id, p_do: what, p_reply: reply }); if (error) throw error; return data; };
export const clean = () => sql(`delete from auth.users where email like '%@test.invalid'; delete from private.submissions; delete from private.rates; delete from private.errors; delete from private.translation_use; delete from private.check_use; delete from private.check_health;`);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
