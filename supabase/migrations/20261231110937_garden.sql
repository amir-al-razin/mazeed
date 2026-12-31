-- Mazeed. Two rules shape everything here:
--   1. `public` holds only what anyone may read. A line that is waiting, declined or hidden is never in it.
--   2. Nothing stored can tell that two shared lines came from the same person.

-- Tables and functions, these and any made later, are closed to everyone until a grant opens them.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated, service_role;

create schema private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

create extension if not exists pg_cron;

-- ---------------------------------------------------------------- tables

-- Every shared line, whatever became of it. One secret per line, never one per person.
create table private.submissions (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 2 and 280),
  lang text not null check (lang in ('en','ar','bn','ur','tr','id','ms','fr','es','de','und')),
  parent uuid,
  status text not null default 'waiting' check (status in ('waiting','up','declined','hidden')),
  flags text[] not null default '{}',
  key_hash bytea not null unique,
  text_key bytea not null,
  reply text check (char_length(reply) <= 400),
  created_on date not null default current_date,
  decided_on date
);
create index submissions_status on private.submissions (status, created_on, id);
create index submissions_text_key on private.submissions (text_key);

-- What the world shows. No time, no source, only the day it was approved.
create table public.lines (
  id uuid primary key references private.submissions (id) on delete cascade,
  text text not null,
  lang text not null,
  parent uuid references public.lines (id) on delete set null,
  place double precision not null default random(),
  day date not null default current_date,
  reminded boolean not null default false
);
create index lines_place on public.lines (place);
create index lines_day on public.lines (day desc, place);
create index lines_parent on public.lines (parent);

create table public.translations (
  line_id uuid not null references public.lines (id) on delete cascade,
  lang text not null check (lang in ('en','ar','bn','ur','tr','id','ms','fr','es','de')),
  text text not null,
  provider text not null,
  primary key (line_id, lang)
);

-- A signed-in person's own garden. Nobody else's rows are ever visible.
create table public.garden (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 40),
  text text not null check (char_length(text) <= 280),
  lang text not null check (char_length(lang) <= 3),
  en text check (char_length(en) <= 600),
  date bigint not null,
  shared boolean not null default false,
  from_other boolean not null default false,
  species text not null check (char_length(species) <= 12),
  hue integer not null,
  seed bigint not null,
  gone boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index garden_updated on public.garden (user_id, updated_at);

create table private.reviewers (user_id uuid primary key references auth.users (id) on delete cascade);

create table private.reports (
  id bigint generated always as identity primary key,
  line_id uuid not null references private.submissions (id) on delete cascade,
  reason text not null check (reason in ('harmful','private','translation','other')),
  day date not null default current_date
);
create index reports_line on private.reports (line_id);

-- Limits. A source is a network address scrambled with a salt that is thrown away within two days.
create table private.salts (day date primary key default current_date, salt bytea not null);
create table private.rates (
  bucket text not null, source bytea not null, slot timestamptz not null, n integer not null default 1,
  primary key (bucket, source, slot)
);
create index rates_slot on private.rates (slot);

-- Words that send a line to the top or the bottom of the reviewer's list. Editable without a new release.
create table private.words (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('distress','abuse','spam','contact')),
  pattern text not null,
  unique (kind, pattern)
);

create table private.errors (
  day date not null default current_date, version text not null, place text not null, message text not null, n integer not null default 1,
  primary key (day, version, place, message)
);

create table private.translation_use (month date primary key, chars bigint not null default 0);

alter table private.submissions enable row level security;
alter table private.reviewers enable row level security;
alter table private.reports enable row level security;
alter table private.salts enable row level security;
alter table private.rates enable row level security;
alter table private.words enable row level security;
alter table private.errors enable row level security;
alter table private.translation_use enable row level security;
alter table public.lines enable row level security;
alter table public.translations enable row level security;
alter table public.garden enable row level security;

revoke all on all tables in schema private from public, anon, authenticated, service_role;
revoke all on all tables in schema public from public, anon, authenticated, service_role;

grant select on public.lines, public.translations to anon, authenticated;
create policy "anyone reads approved lines" on public.lines for select to anon, authenticated using (true);
create policy "anyone reads their translations" on public.translations for select to anon, authenticated using (true);

grant select, insert, update, delete on public.garden to authenticated;
create policy "own garden: read" on public.garden for select to authenticated using ((select auth.uid()) = user_id);
create policy "own garden: add" on public.garden for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own garden: change" on public.garden for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own garden: remove" on public.garden for delete to authenticated using ((select auth.uid()) = user_id);

-- Live arrivals: anyone may listen to one topic, and nobody may speak on it except the database.
create policy "anyone listens to the garden" on realtime.messages for select to anon, authenticated
  using ((select realtime.topic()) = 'garden' and extension = 'broadcast');

-- ---------------------------------------------------------------- helpers

create function private.garden_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if new.gone then new.text := ''; new.en := null; end if;
  if tg_op = 'INSERT' and (select count(*) from public.garden g where g.user_id = new.user_id) >= 5000 then
    raise exception 'garden is full' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger garden_touch before insert or update on public.garden for each row execute function private.garden_touch();

create function private.is_reviewer() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.reviewers r where r.user_id = (select auth.uid()))
$$;

-- Who is asking, for limits only. The address itself is never stored.
create function private.source(p_ip text default null) returns bytea language plpgsql security definer set search_path = '' as $$
declare h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb; ip text; s bytea;
begin
  ip := coalesce(p_ip, h->>'cf-connecting-ip', h->>'x-real-ip', trim(split_part(h->>'x-forwarded-for', ',', 1)), 'none');
  -- One home on IPv6 holds many addresses, so count the network rather than the device.
  if ip like '%:%' then begin ip := host(network(set_masklen(ip::inet, 64))); exception when others then null; end; end if;
  insert into private.salts (day, salt) values (current_date, extensions.gen_random_bytes(32)) on conflict do nothing;
  select salt into s from private.salts where day = current_date;
  return sha256(s || convert_to(ip, 'UTF8'));
end $$;

create function private.allow(p_bucket text, p_limit integer, p_every interval, p_source bytea) returns boolean language plpgsql security definer set search_path = '' as $$
declare c integer; s timestamptz := date_bin(p_every, now(), timestamptz '2026-01-01');
begin
  insert into private.rates as r (bucket, source, slot) values (p_bucket, p_source, s)
    on conflict (bucket, source, slot) do update set n = r.n + 1 returning n into c;
  return c <= p_limit;
end $$;

create function private.clean(t text) returns text language sql immutable set search_path = '' as $$
  -- Control, zero-width and direction-override characters are removed (zero-width joiners stay, some scripts need them).
  select trim(regexp_replace(regexp_replace(normalize(coalesce(t, ''), NFC), '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]', '', 'g'), '\s+', ' ', 'g'))
$$;

-- One plain form for comparing: small letters, plain digits, no vowel marks, one kind of alif and yeh.
create function private.alike(t text) returns text language sql immutable set search_path = '' as $$
  select translate(regexp_replace(normalize(t, NFKC), '[\u0640\u064b-\u065f\u0670\u200c\u200d]', '', 'g'),
    '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹০১২৩৪৫৬৭৮৯أإآٱىيكةہھ’', '012345678901234567890123456789ااااییکههه''')
$$;
create function private.plain(t text) returns text language sql immutable set search_path = '' as $$
  select private.alike(lower(private.clean(t)))
$$;

create function private.screen(p_text text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p text := private.plain(p_text); f text[] := '{}'; no text; digits text;
begin
  digits := regexp_replace(p, '\m(1[34]|19|20)\d\d\M', ' ', 'g');
  if p ~ '[^\s@]+@[^\s@]+\.[a-z]{2,}' or p ~ '(^|\s)@[a-z0-9_.]{3,}' or digits ~ '\d([ ().-]{0,2}\d){8,}' then no := 'contact'; end if;
  if p ~ '(https?:|www\.|\w\s?(\.|\(dot\)|\[dot\]| dot )\s?(com|net|org|info|biz|xyz|shop|site|online|app|link|store|club|top|io|bd|pk|ly|co|uk|ru|tk)\M|\w\.(me|gl|gg|to|in|be)/)' then no := coalesce(no, 'link'); end if;
  select coalesce(array_agg(distinct w.kind), '{}') into f from private.words w where p ~ w.pattern;
  if p ~ '(.)\1{9,}' or p ~ '(\m\w+\M)(\W+\1\M){5,}' or (char_length(p_text) > 24 and p_text ~ '[A-Z]' and p_text !~ '[a-z]') then f := f || 'spam'::text; end if;
  return jsonb_build_object('no', no, 'flags', to_jsonb(array(select distinct unnest(f) order by 1)));
end $$;

create function private.tell(p_event text, p_payload jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(p_payload, p_event, 'garden', true);
exception when others then
  -- A quiet live channel must never stop a line from being saved, removed or hidden.
  raise warning 'broadcast failed: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------- what visitors can do

create function private.submit_line(p_text text, p_lang text, p_key text, p_parent uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text := private.clean(p_text); k bytea; tk bytea; s private.submissions; v jsonb; src bytea; f text[]; par uuid;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return '{"ok":false,"why":"bad"}'; end if;
  k := sha256(convert_to(p_key, 'UTF8'));
  -- The same request sent twice (a weak connection) is one line.
  select * into s from private.submissions where key_hash = k;
  if found then return jsonb_build_object('ok', true, 'id', s.id, 'status', s.status, 'care', 'distress' = any (s.flags)); end if;
  if char_length(t) < 2 or t !~ '\w' then return '{"ok":false,"why":"empty"}'; end if;
  if char_length(t) > 280 then return '{"ok":false,"why":"long"}'; end if;
  src := private.source();
  if not private.allow('write-hour', 20, interval '1 hour', src) or not private.allow('write-day', 60, interval '1 day', src)
    or not private.allow('write-all', 600, interval '1 hour', '\x00') then return '{"ok":false,"why":"slow"}'; end if;
  v := private.screen(t); f := array(select jsonb_array_elements_text(v->'flags'));
  -- Someone in distress is never simply turned away: a person reads it first.
  if v->>'no' is not null and not 'distress' = any (f) then return jsonb_build_object('ok', false, 'why', v->>'no'); end if;
  if v->>'no' is not null then f := f || (v->>'no'); end if;
  tk := sha256(convert_to(regexp_replace(private.plain(t), '\W+', '', 'g'), 'UTF8'));
  if exists (select 1 from private.submissions x where x.text_key = tk) then f := f || 'repeat'::text; end if;
  select l.id into par from public.lines l where l.id = p_parent;
  insert into private.submissions (text, lang, parent, flags, key_hash, text_key)
    values (t, case when p_lang in ('en','ar','bn','ur','tr','id','ms','fr','es','de') then p_lang else 'und' end, par, f, k, tk) returning * into s;
  return jsonb_build_object('ok', true, 'id', s.id, 'status', 'waiting', 'care', 'distress' = any (f));
exception when unique_violation then
  select * into s from private.submissions where key_hash = k;
  return jsonb_build_object('ok', true, 'id', s.id, 'status', s.status, 'care', 'distress' = any (s.flags));
end $$;

-- What became of a line, for whoever holds its key.
create function private.line_status(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('id', s.id, 'status', s.status, 'reply', s.reply, 'reminded', coalesce(l.reminded, false))
    from private.submissions s left join public.lines l on l.id = s.id where s.key_hash = sha256(convert_to(p_key, 'UTF8'))), '{"status":"unknown"}')
$$;

create function private.take_back(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s private.submissions;
begin
  delete from private.submissions where key_hash = sha256(convert_to(coalesce(p_key, ''), 'UTF8')) returning * into s;
  if s.status = 'up' then perform private.tell('gone', jsonb_build_object('id', s.id)); end if;
  return '{"ok":true}';
end $$;

-- "Me too". Remembers only that the line reminded somebody, never who or how many.
create function private.remind(p_line uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.allow('remind', 120, interval '1 hour', private.source()) then return '{"ok":false,"why":"slow"}'; end if;
  update public.lines set reminded = true where id = p_line and not reminded;
  if exists (select 1 from public.lines where id = p_line) and private.allow('tell:' || p_line, 1, interval '10 minutes', '\x00') then
    perform private.tell('reminded', jsonb_build_object('id', p_line));
  end if;
  return '{"ok":true}';
end $$;

create function private.report_line(p_line uuid, p_reason text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare src bytea := private.source();
begin
  if p_reason not in ('harmful','private','translation','other') then return '{"ok":false,"why":"bad"}'; end if;
  if not private.allow('report', 20, interval '1 day', src) then return '{"ok":false,"why":"slow"}'; end if;
  -- One report from one place about one line is enough, and fifty is plenty for anybody to notice.
  if private.allow('report:' || p_line, 1, interval '1 day', src) and (select count(*) from private.reports where line_id = p_line) < 50
    and exists (select 1 from public.lines where id = p_line) then
    insert into private.reports (line_id, reason) values (p_line, p_reason);
  end if;
  return '{"ok":true}';
end $$;

create function private.log_error(p_message text, p_place text, p_version text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.allow('error', 20, interval '1 hour', private.source()) or not private.allow('error-all', 500, interval '1 day', '\x00') then return; end if;
  insert into private.errors as e (version, place, message) values (left(coalesce(p_version, ''), 20), left(coalesce(p_place, ''), 120), left(private.clean(p_message), 200))
    on conflict (day, version, place, message) do update set n = e.n + 1;
end $$;

-- A signed-in person removes their account and everything synced with it.
create function private.forget_me() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or private.is_reviewer() then return '{"ok":false}'; end if;
  delete from auth.users where id = (select auth.uid());
  return '{"ok":true}';
end $$;

-- ---------------------------------------------------------------- the reviewer

create function private.review_list(p_show text, p_find text, p_skip integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if not private.is_reviewer() then raise exception 'not allowed' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) - 'rank'), '[]') into r from (
    select s.id, s.text, s.lang, s.status, s.flags, s.reply, s.created_on, p.text as parent_text,
      (select jsonb_agg(distinct q.reason) from private.reports q where q.line_id = s.id) as reports,
      (select jsonb_agg(jsonb_build_object('lang', t.lang, 'text', t.text)) from public.translations t where t.line_id = s.id) as translations,
      case when 'distress' = any (s.flags) then 0 when s.flags && array['abuse','spam'] then 2 else 1 end as rank
    from private.submissions s left join private.submissions p on p.id = s.parent
    where case p_show when 'reported' then s.status = 'up' and exists (select 1 from private.reports q where q.line_id = s.id) else s.status = p_show end
      and (coalesce(p_find, '') = '' or position(private.plain(p_find) in private.plain(s.text)) > 0)
    -- Within a day the order is shuffled, so two lines written one after the other do not go up one after the other.
    order by (case when p_show = 'waiting' then case when 'distress' = any (s.flags) then 0 when s.flags && array['abuse','spam'] then 2 else 1 end end),
      (case when p_show = 'waiting' then s.created_on end), s.decided_on desc nulls last, s.id
    limit 25 offset greatest(0, coalesce(p_skip, 0))) x;
  return jsonb_build_object('items', r, 'waiting', (select count(*) from private.submissions where status = 'waiting'),
    'reported', (select count(distinct q.line_id) from private.reports q join public.lines l on l.id = q.line_id));
end $$;

create function private.review_decide(p_id uuid, p_do text, p_reply text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s private.submissions; was text; pl double precision; l public.lines;
begin
  if not private.is_reviewer() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from private.submissions where id = p_id for update;
  if not found then return '{"ok":false,"why":"gone"}'; end if;
  was := s.status;
  if p_do = 'reply' then update private.submissions set reply = nullif(private.clean(p_reply), '') where id = p_id; return '{"ok":true}'; end if;
  if p_do = 'keep' then delete from private.reports where line_id = p_id; return '{"ok":true}'; end if;
  if p_do = 'untranslate' then delete from public.translations where line_id = p_id; delete from private.reports where line_id = p_id and reason = 'translation'; return '{"ok":true}'; end if;
  if p_do not in ('up','declined','hidden','waiting') then return '{"ok":false,"why":"bad"}'; end if;
  update private.submissions set status = p_do, decided_on = case when p_do = 'waiting' then null else current_date end where id = p_id;
  if p_do = 'up' then
    -- A line stands next to the one that reminded it, so both are fetched together.
    select x.place into pl from public.lines x where x.id = s.parent;
    insert into public.lines (id, text, lang, parent, place) values (s.id, s.text, s.lang, case when pl is not null then s.parent end, coalesce(pl + random() * 1e-9, random()))
      on conflict (id) do nothing returning * into l;
    if l.id is not null then perform private.tell('new', to_jsonb(l)); end if;
  else
    delete from public.lines where id = p_id;
    delete from private.reports where line_id = p_id;
    if was = 'up' then perform private.tell('gone', jsonb_build_object('id', p_id)); end if;
  end if;
  return jsonb_build_object('ok', true, 'was', was);
end $$;

create function private.review_problems() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_reviewer() then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from (select day, version, place, message, n from private.errors order by day desc, n desc limit 40) e);
end $$;

-- ---------------------------------------------------------------- translation, for the server function only

create function private.translation_begin(p_line uuid, p_lang text, p_ip text, p_month_limit bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.lines; m date := date_trunc('month', now())::date; used bigint; t public.translations;
begin
  select * into l from public.lines where id = p_line;
  if not found then return '{"why":"gone"}'; end if;
  select * into t from public.translations where line_id = p_line and lang = p_lang;
  if found then return jsonb_build_object('done', t.text); end if;
  if not private.allow('translate', 60, interval '1 hour', private.source(p_ip)) then return '{"why":"slow"}'; end if;
  insert into private.translation_use as u (month, chars) values (m, char_length(l.text)) on conflict (month) do update set chars = u.chars + char_length(l.text) returning chars into used;
  if used > p_month_limit then return '{"why":"full"}'; end if;
  return jsonb_build_object('text', l.text, 'lang', l.lang);
end $$;

create function private.translation_save(p_line uuid, p_lang text, p_text text, p_provider text) returns void language sql security definer set search_path = '' as $$
  insert into public.translations (line_id, lang, text, provider) select l.id, p_lang, left(p_text, 1200), p_provider from public.lines l where l.id = p_line on conflict do nothing
$$;

-- ---------------------------------------------------------------- accounts and upkeep

-- New accounts come only from Google. The reviewer's account is made by hand.
create function private.before_user_created(event jsonb) returns jsonb language sql stable set search_path = '' as $$
  select case when event->'user'->'app_metadata'->>'provider' = 'google' then '{}'::jsonb
    else '{"error":{"http_code":403,"message":"New accounts are only made with Google."}}'::jsonb end
$$;
grant usage on schema private to supabase_auth_admin;

create function private.tidy() returns void language sql security definer set search_path = '' as $$
  delete from private.rates where slot < now() - interval '2 days';
  delete from private.salts where day < current_date - 1;
  delete from private.submissions where status in ('declined','hidden') and decided_on < current_date - 30;
  delete from private.errors where day < current_date - 14;
  delete from public.garden where gone and updated_at < now() - interval '90 days';
$$;
select cron.schedule('mazeed-tidy', '17 20 * * *', 'select private.tidy()');

-- ---------------------------------------------------------------- doors: thin public functions that run as the caller

create function public.submit_line(p_text text, p_lang text, p_key text, p_parent uuid default null) returns jsonb language sql set search_path = '' as $$ select private.submit_line(p_text, p_lang, p_key, p_parent) $$;
create function public.line_status(p_key text) returns jsonb language sql stable set search_path = '' as $$ select private.line_status(p_key) $$;
create function public.take_back(p_key text) returns jsonb language sql set search_path = '' as $$ select private.take_back(p_key) $$;
create function public.remind(p_line uuid) returns jsonb language sql set search_path = '' as $$ select private.remind(p_line) $$;
create function public.report_line(p_line uuid, p_reason text) returns jsonb language sql set search_path = '' as $$ select private.report_line(p_line, p_reason) $$;
create function public.log_error(p_message text, p_place text, p_version text) returns void language sql set search_path = '' as $$ select private.log_error(p_message, p_place, p_version) $$;
create function public.forget_me() returns jsonb language sql set search_path = '' as $$ select private.forget_me() $$;
create function public.review_list(p_show text, p_find text default '', p_skip integer default 0) returns jsonb language sql set search_path = '' as $$ select private.review_list(p_show, p_find, p_skip) $$;
create function public.review_decide(p_id uuid, p_do text, p_reply text default null) returns jsonb language sql set search_path = '' as $$ select private.review_decide(p_id, p_do, p_reply) $$;
create function public.review_problems() returns jsonb language sql set search_path = '' as $$ select private.review_problems() $$;
create function public.translation_begin(p_line uuid, p_lang text, p_ip text, p_month_limit bigint) returns jsonb language sql set search_path = '' as $$ select private.translation_begin(p_line, p_lang, p_ip, p_month_limit) $$;
create function public.translation_save(p_line uuid, p_lang text, p_text text, p_provider text) returns void language sql set search_path = '' as $$ select private.translation_save(p_line, p_lang, p_text, p_provider) $$;

revoke execute on all functions in schema private from public, anon, authenticated, service_role;
revoke execute on all functions in schema public from public, anon, authenticated, service_role;

grant execute on function private.submit_line, private.line_status, private.take_back, private.remind, private.report_line, private.log_error,
  public.submit_line, public.line_status, public.take_back, public.remind, public.report_line, public.log_error to anon, authenticated;
grant execute on function private.forget_me, public.forget_me, private.review_list, public.review_list, private.review_decide, public.review_decide,
  private.review_problems, public.review_problems to authenticated;
grant execute on function private.translation_begin, public.translation_begin, private.translation_save, public.translation_save to service_role;
grant execute on function private.before_user_created to supabase_auth_admin;

-- ---------------------------------------------------------------- the word lists
-- Patterns are matched against private.plain(), so they are written in small letters: small letters, one alif, no vowel marks.
-- They only sort the reviewer's list. No line is ever turned away because of a word here.

insert into private.words (kind, pattern)
select 'distress', private.alike(p) from unnest(array[
  'kill(ing)? (myself|my self)','\mkms\M','end(ing)? (my life|it all)','want(ed)? to die','wish i (was|were) dead','suicid','self.?harm','(hurt|cut)(ting)? myself','(no|any) reason to live','(don.?t|do not) want to (live|be alive|wake up|be here)','better off without me','can.?t go on',
  'আত্মহত্যা','মরে যেতে','মরতে (চাই|ইচ্ছ)','বাঁচতে (চাই না|ইচ্ছ)','বেঁচে থাকতে (চাই না|ইচ্ছ)','বেঁচে থাকার (কোনো |কোন )?(মানে|ইচ্ছ)','নিজেকে শেষ','atmohotta','attohotta','more jete','morte chai','bachte chai na',
  'انتحار','انتحر','انتحاري','(اريد|ابي|ابغى|عايز|عاوز|بدي) (ان )?(اموت|الموت)','اتمنى (ان اموت|الموت|لو اموت)','(اقتل|اؤذي) نفسي','انهي حياتي','(لا اريد|ما ابي|مش عايز|ما بدي) (ان )?اعيش',
  'خودکشی','خود کشی','مرنا چاہت','مرنے کو (جی|دل)','جینا نہیں چاہت','جینے کا (دل|من) نہیں','جان دے د','خود کو ختم','اپنی جان لے','khud ?kushi','marna chaht','jeena nahi','jina nahi',
  'intihar','ölmek isti','yaşamak istemi','canıma kıy','kendimi öldür',
  'bunuh diri','(ingin|mau|pengen|pengin|nak|rasa nak) mati\M','(tidak|tak|nggak|gak) (ingin|mau|nak) hidup','(akhiri|mengakhiri|tamatkan) hidup',
  '(envie de|veux) mourir','me tuer\M','en finir avec la vie','plus envie de vivre',
  'quiero morir','matarme','quitarme la vida','no quiero (vivir|seguir viviendo)',
  'selbstmord','suizid','mich umbringen','(will|möchte) sterben','nicht mehr leben']) p
on conflict do nothing;

insert into private.words (kind, pattern)
select 'abuse', private.alike(p) from unnest(array[
  '\mfuck','\mshit\M','\mbitch','\mcunt','\mwhore','\mslut','\mbastard','\masshole','\mfagg?ot','\mnigg','\mretard','\mrap(e|ist)\M','\mterrorist','kill (all|every|the) ','death to','(burn|die) in hell','go to hell','\minfidel','\mk[au]f+[ai]r','\mkuffar','\mmurtad',
  'হারামি','হারামজাদা','কুত্তা','শুয়োর','শুওর','বেশ্যা','মাগী','খানকি','চোদ','বাল ছ','মালাউন','কাফের','কাফির','জঙ্গি','\mharami','\mkutta\M','\mmagi\M','\mkhanki','\mchod','\mbokachoda',
  'كافر','كفار','كلب','خنزير','عاهر','شرموط','قحب','لعنه الله على','يلعن','اقتلوا','الموت ل','رافضي','ناصبي',
  'کتے','کتا ','حرامی','حرام زاد','کمین','رنڈی','بھڑو','چوت','سور ','لعنت','رافضی','bhenchod','madarchod','\mrandi\M','\mkamina',
  'orospu','\msiktir','\mamk\M','\mpiç\M','\mşerefsiz','\mgavur',
  '\manjing\M','\mbangsat','\mkontol','\mngentot','\mpelacur','\mbabi\M','\mpukimak','\mbodoh\M',
  '\mputain','\mpute\M','\mconnard','\msalope','\menculé','\mputa\M','\mhijo de puta','\mmierda','\mmaricón','\mhurensohn','\mschlampe','\mfotze','\marschloch','\mscheiß']) p
on conflict do nothing;

insert into private.words (kind, pattern)
select 'spam', private.alike(p) from unnest(array[
  'subscribe','click (here|the link)','buy now','order now','limited offer','\mdiscount','\mpromo','\mcrypto','\mbitcoin','\mforex','\mcasino','\mbetting','earn (money|\$|daily)','work from home','\mloan\M','free gift','follow (me|us|my)','my (channel|page|shop|store)',
  'ইনকাম','অফার','সাবস্ক্রাইব','লোন','ডিসকাউন্ট','আয় করুন','اربح','خصم ','اشترك','قناتي','تابعوني','متجر','کمائیں','سبسکرائب','ڈسکاؤنٹ','میرا چینل','abone ol','indirim','kazan(ç|mak) için','slot gacor','\mjudi\M','diskon','abonnez','gagnez de l','suscr[ií]bete','gana dinero','abonniert']) p
on conflict do nothing;

insert into private.words (kind, pattern)
select 'contact', private.alike(p) from unnest(array[
  'whats ?app','\mtelegram','\minstagram','\mfacebook','\msnapchat','\mtiktok','\mimo\M','(dm|call|text|message|inbox) me','my number','হোয়াটসঅ্যাপ','ইনবক্স','ফোন নম্বর','واتس','تلجرام','انستا','واٹس','رابطہ کریں']) p
on conflict do nothing;
