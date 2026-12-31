-- Shared lines are checked by a program, not by a person sitting and waiting for them.
--   1. Nothing is ever shown unchecked. No answer, a strange answer, no key or no credit all mean: it waits.
--   2. Limits count people without knowing them: salted codes that are thrown away within two days.
create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------- tables

-- Numbers and places that may be changed without a new release.
create table private.limits (name text primary key, n integer not null, about text not null);
insert into private.limits values
  ('gap_seconds', 180, 'Seconds between two shared lines from one device'),
  ('device_day', 5, 'Shared lines a day from one device'),
  ('browser_ten', 5, 'Shared lines in ten minutes from one network with the same kind of browser'),
  ('browser_day', 15, 'The same, in a day'),
  ('network_ten', 25, 'Shared lines in ten minutes from one network. A mosque or a phone company is one network'),
  ('network_day', 150, 'The same, in a day'),
  ('flood_ten', 60, 'More lines than this in ten minutes, from everyone together, and new ones are held back for half an hour'),
  ('all_day', 2000, 'Shared lines a day from everyone together'),
  ('reports_look', 2, 'Reports in one day, from different networks, before a line is checked again'),
  ('reports_hide', 4, 'Reports in one day, from different networks, before a line is hidden without asking anyone'),
  ('hides_hour', 10, 'Most lines that reports alone can hide in an hour');
create table private.settings (name text primary key, value text not null);

alter table private.submissions
  -- When it is next due to be checked. Empty: nothing to do.
  add column next_check timestamptz,
  add column held boolean not null default false,
  add column tries smallint not null default 0,
  add column bad smallint not null default 0,
  add column redo smallint not null default 0,
  add column kept boolean not null default false,
  add column decided_by text check (decided_by in ('ai','rules','person')),
  add column why text check (why in ('not_gratitude','spam','contact','private','unkind','sexual','mockery','politics','distress','unsure','same','reported'));
create index submissions_next_check on private.submissions (next_check) where next_check is not null;
update private.submissions set decided_by = 'person' where status <> 'waiting';
update private.submissions set next_check = current_date, held = false where status = 'waiting' and not 'distress' = any (flags);
update private.submissions set held = true, why = 'distress' where status = 'waiting' and 'distress' = any (flags);

create table private.check_use (day date primary key default current_date, calls integer not null default 0, cost numeric not null default 0);
create table private.check_health (one boolean primary key default true check (one), state text not null, at timestamptz not null default now());

alter table private.limits enable row level security;
alter table private.settings enable row level security;
alter table private.check_use enable row level security;
alter table private.check_health enable row level security;
revoke all on private.limits, private.settings, private.check_use, private.check_health from public, anon, authenticated, service_role;

-- Words no shared line may hold, whoever wrote it. The same list is in src/foul.json, and a test keeps them equal.
alter table private.words drop constraint words_kind_check;
alter table private.words add constraint words_kind_check check (kind in ('distress','abuse','spam','contact','foul'));
insert into private.words (kind, pattern) select 'foul', private.alike(p) from jsonb_array_elements_text($json$["\\mfuck", "motherf", "\\mbitch", "\\mcunt", "\\mwhore", "\\mslut\\M", "\\masshole", "\\mfagg?ot", "\\mnigg(er|a)", "হারামজাদা", "খানকি", "বেশ্যা", "চোদ(?!্দ)", "\\mkhanki", "\\mbokachoda", "شرموط", "قحب(ه|ة|ا)", "عاهر", "ابن الكلب", "حرام زاد", "رنڈی", "بھڑو", "\\mbhenchod", "\\mmadarchod", "orospu", "\\msiktir", "\\mamk\\M", "\\mşerefsiz", "\\mkontol", "\\mngentot", "\\mbangsat", "\\mpukimak", "\\mconnard", "\\msalope", "\\mencul[ée]", "\\mhijo de puta", "\\mmaric[oó]n", "\\mhurensohn", "\\mfotze", "\\marschloch"]$json$::jsonb) p on conflict do nothing;
-- "চোদ্দ" is fourteen.
update private.words set pattern = 'চোদ(?!্দ)' where kind = 'abuse' and pattern = private.alike('চোদ');

-- ---------------------------------------------------------------- helpers

create function private.lim(p_name text) returns integer language sql stable security definer set search_path = '' as $$ select n from private.limits where name = p_name $$;

create or replace function private.screen(p_text text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p text := private.plain(p_text); f text[] := '{}'; no text; digits text;
begin
  digits := regexp_replace(p, '\m(1[34]|19|20)\d\d\M', ' ', 'g');
  if p ~ '[^\s@]+@[^\s@]+\.[a-z]{2,}' or p ~ '(^|\s)@[a-z0-9_.]{3,}' or digits ~ '\d([ ().-]{0,2}\d){8,}' then no := 'contact'; end if;
  if p ~ '(https?:|www\.|\w\s?(\.|\(dot\)|\[dot\]| dot )\s?(com|net|org|info|biz|xyz|shop|site|online|app|link|store|club|top|io|bd|pk|ly|co|uk|ru|tk)\M|\w\.(me|gl|gg|to|in|be)/)' then no := coalesce(no, 'link'); end if;
  select coalesce(array_agg(distinct w.kind), '{}') into f from private.words w where p ~ w.pattern;
  if 'foul' = any (f) then no := coalesce(no, 'unkind'); end if;
  if p ~ '(.)\1{9,}' or p ~ '(\m\w+\M)(\W+\1\M){5,}' then f := f || 'spam'::text; no := coalesce(no, 'repeat'); end if;
  if char_length(p_text) > 24 and p_text ~ '[A-Z]' and p_text !~ '[a-z]' then f := f || 'spam'::text; end if;
  return jsonb_build_object('no', no, 'flags', to_jsonb(array(select distinct unnest(f) order by 1)));
end $$;

-- Wake the checker. It is told which line came last and nothing else; the words never travel this way.
create function private.kick(p_first uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare u text;
begin
  select value into u from private.settings where name = 'check_url';
  if u is not null then perform net.http_post(url := u, body := jsonb_build_object('first', p_first), timeout_milliseconds := 40000); end if;
exception when others then
  raise warning 'the checker could not be woken: %', sqlerrm;
end $$;

-- A code for something a visitor sends, mixed with the salt of the day.
create function private.scrambled(p_kind text, p_what text) returns bytea language plpgsql security definer set search_path = '' as $$
declare s bytea;
begin
  insert into private.salts (day, salt) values (current_date, extensions.gen_random_bytes(32)) on conflict do nothing;
  select salt into s from private.salts where day = current_date;
  return sha256(s || convert_to(p_kind || ':' || coalesce(p_what, ''), 'UTF8'));
end $$;

-- A note of when somebody began to write, signed so that it cannot be made up.
create function private.write_mark(p_at bigint, p_day date) returns text language sql stable security definer set search_path = '' as $$
  select p_at || '.' || encode(sha256(salt || convert_to('begin:' || p_at || ':', 'UTF8') || salt), 'hex') from private.salts where day = p_day
$$;
create function private.begin_write() returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.scrambled('begin', '');
  -- A little randomness in the thousandths keeps two people's notes apart.
  return private.write_mark((extract(epoch from clock_timestamp()) * 1000)::bigint * 1000 + floor(random() * 1000)::bigint, current_date);
end $$;

-- The one place where a line changes state, whoever decided it.
create function private.set_state(p_id uuid, p_do text, p_by text, p_why text) returns text language plpgsql security definer set search_path = '' as $$
declare s private.submissions; pl double precision; l public.lines;
begin
  select * into s from private.submissions where id = p_id for update;
  if not found then return null; end if;
  update private.submissions set status = p_do, decided_by = case when p_do = 'waiting' then null else p_by end, why = p_why, next_check = null, bad = 0, tries = 0,
    held = (p_do = 'waiting'), kept = (p_do = 'up' and p_by = 'person'), decided_on = case when p_do = 'waiting' then null else current_date end where id = p_id;
  if p_do = 'up' then
    -- A line stands next to the one that reminded it, so both are fetched together.
    select x.place into pl from public.lines x where x.id = s.parent;
    insert into public.lines (id, text, lang, parent, place) values (s.id, s.text, s.lang, case when pl is not null then s.parent end, coalesce(pl + random() * 1e-9, random()))
      on conflict (id) do nothing returning * into l;
    if l.id is not null then perform private.tell('new', to_jsonb(l)); end if;
  else
    delete from public.lines where id = p_id;
    delete from private.reports where line_id = p_id and p_by = 'person';
    if s.status = 'up' then perform private.tell('gone', jsonb_build_object('id', p_id)); end if;
  end if;
  return s.status;
end $$;

-- ---------------------------------------------------------------- sharing

drop function public.submit_line(text, text, text, uuid);
drop function private.submit_line(text, text, text, uuid);

create function private.submit_line(p_text text, p_lang text, p_key text, p_parent uuid, p_begun text, p_device text, p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text := private.clean(p_text); k bytea; tk bytea; s private.submissions; o private.submissions; v jsonb; net bytea; kind bytea; dev bytea; f text[]; par uuid; h jsonb; last timestamptz; n integer; at bigint; age numeric; flood boolean; again boolean := false;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return '{"ok":false,"why":"bad"}'; end if;
  -- A field no person can see. Only a program fills it in.
  if coalesce(p_name, '') <> '' then return '{"ok":false,"why":"robot"}'; end if;
  net := private.source();
  if not private.allow('try', 200, interval '1 hour', net) then return '{"ok":false,"why":"busy","wait":1800}'; end if;
  k := sha256(convert_to(p_key, 'UTF8')); tk := sha256(convert_to(regexp_replace(private.plain(t), '\W+', '', 'g'), 'UTF8'));
  select * into s from private.submissions where key_hash = k for update;
  if found then
    -- The same request sent twice (a weak connection) is one line. Changed words after a kind no are another try at the same line.
    if s.status <> 'declined' or s.text_key = tk or s.decided_by = 'person' then return jsonb_build_object('ok', true, 'id', s.id, 'status', s.status, 'care', 'distress' = any (s.flags), 'why', s.why); end if;
    if s.redo >= 3 then return '{"ok":false,"why":"enough"}'; end if;
    again := true;
  end if;
  if char_length(t) < 2 or t !~ '\w' then return '{"ok":false,"why":"empty"}'; end if;
  if char_length(t) > 280 then return '{"ok":false,"why":"long"}'; end if;
  v := private.screen(t); f := array(select jsonb_array_elements_text(v->'flags'));
  -- Someone in distress is never simply turned away.
  if v->>'no' is not null and not 'distress' = any (f) then return jsonb_build_object('ok', false, 'why', v->>'no'); end if;
  if v->>'no' is not null then f := array(select distinct unnest(f || (v->>'no'))); end if;
  if not 'distress' = any (f) then
    if exists (select 1 from private.submissions x where x.text_key = tk and x.status = 'up') then return '{"ok":false,"why":"same"}'; end if;
    -- These very words were turned down a short while ago: the answer is the same, and costs nothing.
    select * into o from private.submissions x where x.text_key = tk and x.status = 'declined' and x.why is not null and x.why not in ('same','unsure') limit 1;
    if found then return jsonb_build_object('ok', false, 'why', o.why); end if;
  end if;
  if exists (select 1 from private.submissions x where x.text_key = tk) then f := f || 'repeat'::text; end if;

  if not again then
    begin
      at := split_part(p_begun, '.', 1)::bigint;
    exception when others then at := null; end;
    if at is null or not coalesce(p_begun = private.write_mark(at, current_date) or p_begun = private.write_mark(at, current_date - 1), false) then return '{"ok":false,"why":"early","wait":4}'; end if;
    age := extract(epoch from clock_timestamp()) - at / 1e6;
    if age < 3 or age > 72000 then return jsonb_build_object('ok', false, 'why', 'early', 'wait', case when age < 3 then ceil(3 - age) else 4 end); end if;

    h := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
    kind := private.scrambled('browser', encode(net, 'hex') || (h->>'user-agent') || coalesce(h->>'accept-language', ''));
    if kind = private.scrambled('browser', null) then kind := net; end if;
    -- Without a device's own code, everyone with the same browser on the same network counts as one.
    dev := case when p_device ~ '^[0-9a-f]{32}$' then private.scrambled('device', p_device) else kind end;
    perform pg_advisory_xact_lock(hashtextextended(encode(dev, 'hex'), 7));
    select max(slot), count(*) into last, n from private.rates where bucket = 'shared' and source = dev;
    if last > now() - make_interval(secs => private.lim('gap_seconds')) then
      return jsonb_build_object('ok', false, 'why', 'wait', 'wait', ceil(extract(epoch from last - now()) + private.lim('gap_seconds'))); end if;
    if n >= private.lim('device_day') then return jsonb_build_object('ok', false, 'why', 'day', 'wait', ceil(extract(epoch from (current_date + 1)::timestamptz - now()))); end if;
    if not private.allow('browser-ten', private.lim('browser_ten'), interval '10 minutes', kind) or not private.allow('network-ten', private.lim('network_ten'), interval '10 minutes', net) then
      return jsonb_build_object('ok', false, 'why', 'busy', 'wait', ceil(extract(epoch from date_bin('10 minutes', now(), timestamptz '2026-01-01') + interval '10 minutes' - now()))); end if;
    if not private.allow('browser-day', private.lim('browser_day'), interval '1 day', kind) or not private.allow('network-day', private.lim('network_day'), interval '1 day', net)
      or not private.allow('all-day', private.lim('all_day'), interval '1 day', '\x00') then return '{"ok":false,"why":"busy","wait":21600}'; end if;
    if not private.allow('begun', 1, interval '1 day', private.scrambled('begun', p_begun)) then return '{"ok":false,"why":"early","wait":4}'; end if;
    insert into private.rates (bucket, source, slot) values ('shared', dev, clock_timestamp()) on conflict do nothing;
  end if;
  flood := not private.allow('all-ten', private.lim('flood_ten'), interval '10 minutes', '\x00');
  if flood then f := f || 'flood'::text; end if;

  if again then
    update private.submissions set text = t, text_key = tk, flags = f, status = 'waiting', redo = redo + 1, tries = 0, bad = 0, why = null, decided_by = null, decided_on = null where id = s.id returning * into s;
  else
    select l.id into par from public.lines l where l.id = p_parent;
    insert into private.submissions (text, lang, parent, flags, key_hash, text_key)
      values (t, case when p_lang in ('en','ar','bn','ur','tr','id','ms','fr','es','de') then p_lang else 'und' end, par, f, k, tk) returning * into s;
  end if;
  if 'distress' = any (f) then
    -- Not sent anywhere. It stays with its writer, and with the reviewer if there is one.
    update private.submissions set held = true, why = 'distress', next_check = null where id = s.id;
  else
    -- Only the day is written down, so that waiting lines do not show when they were written.
    update private.submissions set held = false, next_check = case when flood then date_trunc('minute', now()) + interval '30 minutes' else current_date end where id = s.id;
    if not flood then perform private.kick(s.id); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', s.id, 'status', 'waiting', 'care', 'distress' = any (f), 'later', flood);
exception when unique_violation then
  select * into s from private.submissions where key_hash = k;
  if not found then return '{"ok":false,"why":"bad"}'; end if;
  return jsonb_build_object('ok', true, 'id', s.id, 'status', s.status, 'care', 'distress' = any (s.flags));
end $$;

create or replace function private.line_status(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('id', s.id, 'status', s.status, 'reply', s.reply, 'reminded', coalesce(l.reminded, false),
      'why', case when s.decided_by = 'person' and s.why is null then null else s.why end, 'care', 'distress' = any (s.flags), 'held', s.held, 'slow', s.tries > 0 or 'flood' = any (s.flags))
    from private.submissions s left join public.lines l on l.id = s.id where s.key_hash = sha256(convert_to(p_key, 'UTF8'))), '{"status":"unknown"}')
$$;

-- ---------------------------------------------------------------- reports

create or replace function private.report_line(p_line uuid, p_reason text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare src bytea := private.source(); s private.submissions; n integer;
begin
  if p_reason not in ('harmful','private','translation','other') then return '{"ok":false,"why":"bad"}'; end if;
  if not private.allow('report', 10, interval '1 day', src) then return '{"ok":false,"why":"slow"}'; end if;
  -- One report from one network about one line is enough, and fifty is plenty for anybody to notice.
  if private.allow('report:' || p_line, 1, interval '1 day', src) and (select count(*) from private.reports where line_id = p_line) < 50
    and exists (select 1 from public.lines where id = p_line) then
    insert into private.reports (line_id, reason) values (p_line, p_reason);
    -- Only today's count: the codes change every day, so one person coming back daily must not look like many.
    select count(*) into n from private.reports where line_id = p_line and day = current_date and reason <> 'translation';
    select * into s from private.submissions where id = p_line for update;
    if p_reason <> 'translation' and s.status = 'up' and not s.kept then
      if n >= private.lim('reports_hide') and private.allow('autohide', private.lim('hides_hour'), interval '1 hour', '\x00') then perform private.set_state(p_line, 'hidden', 'rules', 'reported');
      elsif n = private.lim('reports_look') then update private.submissions set next_check = current_date, tries = 0, bad = 0 where id = p_line; perform private.kick(p_line); end if;
    end if;
  end if;
  return '{"ok":true}';
end $$;

-- ---------------------------------------------------------------- for the checker only

-- Hands out a few lines that are due, and lends each to one worker for two minutes.
create function private.check_claim(p_first uuid, p_max integer, p_calls integer, p_cost numeric) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u private.check_use; r jsonb; room integer; calm boolean;
begin
  insert into private.check_use (day) values (current_date) on conflict do nothing;
  select * into u from private.check_use where day = current_date for update;
  room := least(p_max, p_calls - u.calls);
  if room <= 0 or u.cost >= p_cost then
    if exists (select 1 from private.submissions where next_check <= now()) then perform private.check_note('full'); end if;
    return '{"items":[],"why":"full"}'; end if;
  calm := not exists (select 1 from private.rates where bucket = 'all-ten' and slot = date_bin('10 minutes', now(), timestamptz '2026-01-01') and n > private.lim('flood_ten'));
  with due as (
    select id from private.submissions where next_check <= now() and status in ('waiting','up') and (calm or not 'flood' = any (flags))
    order by (id = p_first) desc nulls last, tries, next_check, id limit room for update skip locked),
  taken as (update private.submissions s set next_check = now() + interval '2 minutes', tries = least(s.tries + 1, 100) from due where s.id = due.id returning s.id, s.text, s.lang, s.redo, s.status = 'up' as again)
  select coalesce(jsonb_agg(to_jsonb(taken)), '[]') into r from taken;
  update private.check_use set calls = calls + jsonb_array_length(r) where day = current_date;
  return jsonb_build_object('items', r);
end $$;

create function private.check_note(p_state text) returns void language sql security definer set search_path = '' as $$
  insert into private.check_health (state) values (left(p_state, 20)) on conflict (one) do update set state = excluded.state, at = now()
$$;

-- What the checker found. Ignored when the line was changed, taken back or decided by a person meanwhile.
create function private.check_save(p_id uuid, p_redo integer, p_verdict text, p_why text, p_calls integer, p_cost numeric) returns text language plpgsql security definer set search_path = '' as $$
declare s private.submissions;
begin
  update private.check_use set cost = cost + greatest(0, coalesce(p_cost, 0)), calls = calls + greatest(0, coalesce(p_calls, 1) - 1) where day = current_date;
  select * into s from private.submissions where id = p_id for update;
  if not found or s.next_check is null or s.redo <> p_redo or s.status not in ('waiting','up') then return 'ignored'; end if;
  if s.status = 'up' then
    -- A second look, asked for by readers.
    if p_verdict = 'decline' or p_why = 'distress' then perform private.set_state(p_id, 'hidden', 'ai', p_why); return 'hidden'; end if;
    if p_verdict in ('approve','hold') then update private.submissions set next_check = null, tries = 0, bad = 0 where id = p_id; return 'stays'; end if;
  elsif p_verdict = 'approve' then
    if exists (select 1 from private.submissions x where x.text_key = s.text_key and x.status = 'up') then perform private.set_state(p_id, 'declined', 'rules', 'same'); return 'declined'; end if;
    perform private.set_state(p_id, 'up', 'ai', null); return 'up';
  elsif p_verdict = 'decline' then
    perform private.set_state(p_id, 'declined', 'ai', p_why); return 'declined';
  elsif p_verdict = 'hold' then
    update private.submissions set held = true, next_check = null, why = p_why, flags = case when p_why = 'distress' and not 'distress' = any (flags) then flags || 'distress'::text else flags end where id = p_id; return 'held';
  end if;
  -- 'bad': an answer that made no sense. After four of those a person has to look. 'down': no answer. Try again for as long as it takes.
  if p_verdict = 'bad' and s.bad >= 3 then
    update private.submissions set held = (status = 'waiting'), next_check = null, bad = 0, why = case when status = 'waiting' then 'unsure' end where id = p_id; return 'held'; end if;
  update private.submissions set bad = bad + (case when p_verdict = 'bad' then 1 else 0 end), next_check = date_trunc('minute', now()) + make_interval(mins => least(15, (2 ^ least(tries, 6) / 2)::integer)) where id = p_id;
  return 'later';
end $$;

-- ---------------------------------------------------------------- the reviewer, now a backup

create or replace function private.review_list(p_show text, p_find text, p_skip integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if not private.is_reviewer() then raise exception 'not allowed' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) - 'rank'), '[]') into r from (
    select s.id, s.text, s.lang, s.status, s.flags, s.reply, s.created_on, s.held, s.why, s.decided_by, p.text as parent_text,
      (select jsonb_agg(distinct q.reason) from private.reports q where q.line_id = s.id) as reports,
      (select jsonb_agg(jsonb_build_object('lang', t.lang, 'text', t.text)) from public.translations t where t.line_id = s.id) as translations,
      case when 'distress' = any (s.flags) then 0 when s.held then 1 when s.flags && array['abuse','spam'] then 3 else 2 end as rank
    from private.submissions s left join private.submissions p on p.id = s.parent
    where case p_show when 'reported' then exists (select 1 from private.reports q where q.line_id = s.id) and (s.status = 'up' or s.why = 'reported') else s.status = p_show end
      and (coalesce(p_find, '') = '' or position(private.plain(p_find) in private.plain(s.text)) > 0)
    -- Within a day the order is shuffled, so it does not show which lines were written together.
    order by (case when p_show = 'waiting' then case when 'distress' = any (s.flags) then 0 when s.held then 1 when s.flags && array['abuse','spam'] then 3 else 2 end end),
      (case when p_show = 'waiting' then s.created_on end), s.decided_on desc nulls last, s.id
    limit 25 offset greatest(0, coalesce(p_skip, 0))) x;
  return jsonb_build_object('items', r, 'waiting', (select count(*) from private.submissions where status = 'waiting'), 'held', (select count(*) from private.submissions where status = 'waiting' and held),
    'reported', (select count(distinct q.line_id) from private.reports q join private.submissions l on l.id = q.line_id where l.status = 'up' or l.why = 'reported'),
    'check', (select jsonb_build_object('state', h.state, 'at', h.at, 'calls', coalesce(u.calls, 0), 'cost', coalesce(u.cost, 0)) from (select 1) one left join private.check_health h on true left join private.check_use u on u.day = current_date));
end $$;

create or replace function private.review_decide(p_id uuid, p_do text, p_reply text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare was text;
begin
  if not private.is_reviewer() then raise exception 'not allowed' using errcode = '42501'; end if;
  select status into was from private.submissions where id = p_id for update;
  if not found then return '{"ok":false,"why":"gone"}'; end if;
  if p_do = 'reply' then update private.submissions set reply = nullif(private.clean(p_reply), '') where id = p_id; return '{"ok":true}'; end if;
  if p_do = 'keep' then delete from private.reports where line_id = p_id; if was = 'hidden' then perform private.set_state(p_id, 'up', 'person', null); end if; update private.submissions set kept = true, next_check = null where id = p_id; return '{"ok":true}'; end if;
  if p_do = 'untranslate' then delete from public.translations where line_id = p_id; delete from private.reports where line_id = p_id and reason = 'translation'; return '{"ok":true}'; end if;
  if p_do not in ('up','declined','hidden','waiting') then return '{"ok":false,"why":"bad"}'; end if;
  if p_do = 'up' then delete from private.reports where line_id = p_id; end if;
  perform private.set_state(p_id, p_do, 'person', null);
  return jsonb_build_object('ok', true, 'was', was);
end $$;

-- ---------------------------------------------------------------- upkeep

create or replace function private.tidy() returns void language sql security definer set search_path = '' as $$
  delete from private.rates where slot < now() - interval '2 days';
  delete from private.salts where day < current_date - 1;
  -- Held and never looked at by anybody: it was not shared, and the writer is told so.
  update private.submissions set status = 'declined', held = false, decided_by = 'rules', why = coalesce(why, 'unsure'), decided_on = current_date where status = 'waiting' and held and created_on < current_date - 30;
  delete from private.submissions where status in ('declined','hidden') and decided_on < current_date - 30;
  delete from private.errors where day < current_date - 14;
  delete from private.check_use where day < current_date - 62;
  delete from public.garden where gone and updated_at < now() - interval '90 days';
$$;
-- Every minute, and only if something is due. This is also what finds the waiting lines once a key is added.
select cron.schedule('mazeed-check', '* * * * *', 'select private.kick() where exists (select 1 from private.submissions where next_check <= now())');
select cron.schedule('mazeed-cron-log', '41 20 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);

-- ---------------------------------------------------------------- doors

create function public.begin_write() returns text language sql set search_path = '' as $$ select private.begin_write() $$;
-- No defaults: a page that was opened before this change keeps its line and sends it again once it is reloaded.
create function public.submit_line(p_text text, p_lang text, p_key text, p_parent uuid, p_begun text, p_device text, p_name text) returns jsonb language sql set search_path = '' as $$ select private.submit_line(p_text, p_lang, p_key, p_parent, p_begun, p_device, p_name) $$;
create function public.check_claim(p_first uuid, p_max integer, p_calls integer, p_cost numeric) returns jsonb language sql set search_path = '' as $$ select private.check_claim(p_first, p_max, p_calls, p_cost) $$;
create function public.check_save(p_id uuid, p_redo integer, p_verdict text, p_why text, p_calls integer, p_cost numeric) returns text language sql set search_path = '' as $$ select private.check_save(p_id, p_redo, p_verdict, p_why, p_calls, p_cost) $$;
create function public.check_note(p_state text) returns void language sql set search_path = '' as $$ select private.check_note(p_state) $$;

revoke execute on function private.lim, private.kick, private.scrambled, private.write_mark, private.begin_write, private.set_state, private.submit_line, private.check_claim, private.check_note, private.check_save,
  public.begin_write, public.submit_line, public.check_claim, public.check_save, public.check_note from public, anon, authenticated, service_role;
grant execute on function private.begin_write, public.begin_write, private.submit_line, public.submit_line to anon, authenticated;
grant execute on function private.check_claim, public.check_claim, private.check_save, public.check_save, private.check_note, public.check_note to service_role;
