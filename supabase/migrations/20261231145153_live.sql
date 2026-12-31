-- Real time for everyone, and nothing missed after a phone has slept.
-- Only what is already public is ever announced: a published line, or the number of one that left.

-- What has lately come and gone, so that a page that was away can ask for just that. It holds no words.
create table private.news (
  n bigint generated always as identity primary key,
  at timestamptz not null default now(),
  event text not null check (event in ('new','gone','reminded')),
  line_id uuid not null
);
alter table private.news enable row level security;
create index news_at on private.news (at);

create or replace function private.tell(p_event text, p_payload jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into private.news (event, line_id) values (p_event, (p_payload->>'id')::uuid);
  perform realtime.send(p_payload, p_event, 'garden', true);
exception when others then
  -- A quiet live channel must never stop a line from being saved, removed or hidden.
  raise warning 'broadcast failed: %', sqlerrm;
end $$;

-- What changed since a mark given earlier. The mark stays ten seconds behind, so that nothing being written at that moment is skipped;
-- a page may therefore hear the same thing twice, and passes over it. Without a mark, or with one too old, it only gets a new mark.
create function private.news_since(p_after bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare first_n bigint; last_n bigint; m bigint;
begin
  select min(n), max(n) into first_n, last_n from private.news;
  last_n := coalesce(last_n, pg_sequence_last_value('private.news_n_seq'::regclass), 0);
  m := coalesce((select min(n) - 1 from private.news where at > now() - interval '10 seconds'), last_n);
  if p_after is null then return jsonb_build_object('mark', m); end if;
  if p_after > last_n or p_after < coalesce(first_n - 1, last_n) then return jsonb_build_object('mark', m, 'old', true); end if;
  return jsonb_build_object('mark', greatest(m, p_after),
    'lines', coalesce((select jsonb_agg(to_jsonb(x) - 'k' order by x.k) from (select l.*, max(w.n) k from private.news w join public.lines l on l.id = w.line_id where w.n > p_after and w.event = 'new' group by l.id order by k desc limit 30) x), '[]'),
    'reminded', coalesce((select jsonb_agg(distinct w.line_id) from private.news w join public.lines l on l.id = w.line_id where w.n > p_after and w.event = 'reminded'), '[]'),
    'gone', coalesce((select jsonb_agg(distinct w.line_id) from private.news w where w.n > p_after and w.event in ('new','gone') and not exists (select 1 from public.lines l where l.id = w.line_id)), '[]'));
end $$;
create function public.news_since(p_after bigint) returns jsonb language sql stable set search_path = '' as $$ select private.news_since(p_after) $$;
revoke execute on function private.news_since, public.news_since from public, anon, authenticated, service_role;
grant execute on function private.news_since, public.news_since to anon, authenticated;

-- The writer's own wait. When something was decided about a line, its writer's page is told to look again, and nothing else:
-- no words, no outcome. The topic can only be worked out by whoever holds the line's key.
create function private.nudge() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'look', 'line:' || encode(sha256(new.key_hash), 'hex'), true); return null;
exception when others then raise warning 'nudge failed: %', sqlerrm; return null;
end $$;
revoke execute on function private.nudge from public, anon, authenticated, service_role;
create trigger nudge after update on private.submissions for each row
  when ((old.status, old.held, old.why, old.reply) is distinct from (new.status, new.held, new.why, new.reply)) execute function private.nudge();
create policy "a writer listens for their own line" on realtime.messages for select to anon, authenticated
  using ((select realtime.topic()) ~ '^line:[0-9a-f]{64}$' and extension = 'broadcast');

create or replace function private.tidy() returns void language sql security definer set search_path = '' as $$
  delete from private.rates where slot < now() - interval '2 days';
  delete from private.salts where day < current_date - 1;
  -- Held and never looked at by anybody: it was not shared, and the writer is told so.
  update private.submissions set status = 'declined', held = false, decided_by = 'rules', why = coalesce(why, 'unsure'), decided_on = current_date where status = 'waiting' and held and created_on < current_date - 30;
  delete from private.submissions where status in ('declined','hidden') and decided_on < current_date - 30;
  delete from private.errors where day < current_date - 14;
  delete from private.check_use where day < current_date - 62;
  delete from private.news where at < now() - interval '1 day';
  delete from public.garden where gone and updated_at < now() - interval '90 days';
$$;
