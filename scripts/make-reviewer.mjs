// Creates the reviewer's account, or gives it a new password. Run by whoever sets up the server, never by the app.
// Needs SUPABASE_URL and SUPABASE_SECRET in the environment, and PASS_FILE: where to write the password (readable by you alone).
import { randomInt } from 'node:crypto'; import { writeFileSync } from 'node:fs'; import { createClient } from '@supabase/supabase-js';
const { SUPABASE_URL: url, SUPABASE_SECRET: key, PASS_FILE: file } = process.env; if (!url || !key || !file) { console.error('SUPABASE_URL, SUPABASE_SECRET and PASS_FILE are needed'); process.exit(1); }
const email = 'reviewer@mazeed.invalid', abc = 'abcdefghjkmnpqrstuvwxyz23456789', password = Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join('')).join('-');
const db = createClient(url, key, { auth: { persistSession: false } }), { data: list, error: e1 } = await db.auth.admin.listUsers({ perPage: 1000 }); if (e1) throw e1; const old = list.users.find((u) => u.email === email);
const r = old ? await db.auth.admin.updateUserById(old.id, { password }) : await db.auth.admin.createUser({ email, password, email_confirm: true }); if (r.error) throw r.error;
writeFileSync(file, password + '\n', { mode: 0o600 }); console.log(r.data.user.id);
