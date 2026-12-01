-- Limits for what the app can send without an account: usage counts, crash reports and feedback.
-- The app's public key ships in every APK (by design), so anyone could otherwise insert rows without
-- end and fill the free database, which would stop every user's backup.
--
--   per install, an hour:   200 usage events · 20 crash reports · 5 feedback messages
--   everyone together, a day: 20,000 usage events · 2,000 crash reports · 200 feedback messages
--
-- A row over a limit is refused with an error starting "rate limit" (the app then drops that batch).
-- Old rows are deleted every night: usage events after 90 days, crash reports after 30 days.
-- Feedback is kept (it is read by hand). Raise the limits here when real use needs it.

create index if not exists app_events_device_idx on public.app_events (device_id, kind, created_at);
create index if not exists app_feedback_device_idx on public.app_feedback (device_id, created_at);

-- Today's count per kind, so the daily limit costs one row update, not a count of the whole day.
create table if not exists public.app_ingest_daily (
  day date not null,
  bucket text not null check (bucket in ('event', 'error', 'feedback')),
  n integer not null default 0,
  primary key (day, bucket)
);
alter table public.app_ingest_daily enable row level security;
revoke all on public.app_ingest_daily from anon, authenticated;

-- Counts one row against today's limit for its kind; throws once the limit is passed. A refused
-- insert rolls back, count included, so the counter never runs past the limit.
create or replace function public._app_ingest_count(p_bucket text, p_day_cap integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today integer;
begin
  insert into public.app_ingest_daily as d (day, bucket, n)
  values (current_date, p_bucket, 1)
  on conflict (day, bucket) do update set n = d.n + 1
  returning n into v_today;
  if v_today > p_day_cap then
    raise exception 'rate limit: the daily % limit is reached, try again tomorrow', p_bucket;
  end if;
end;
$$;
revoke all on function public._app_ingest_count(text, integer) from public, anon, authenticated;

create or replace function public._app_events_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent integer;
  v_hour_cap integer := case new.kind when 'error' then 20 else 200 end;
begin
  select count(*) into v_recent
  from public.app_events
  where device_id = new.device_id and kind = new.kind and created_at > now() - interval '1 hour';
  if v_recent >= v_hour_cap then
    raise exception 'rate limit: too many % rows from this install, try again later', new.kind;
  end if;
  perform public._app_ingest_count(new.kind, case new.kind when 'error' then 2000 else 20000 end);
  return new;
end;
$$;
revoke all on function public._app_events_guard() from public, anon, authenticated;

create or replace function public._app_feedback_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent integer;
begin
  select count(*) into v_recent
  from public.app_feedback
  where device_id = new.device_id and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'rate limit: too much feedback from this install, try again later';
  end if;
  perform public._app_ingest_count('feedback', 200);
  return new;
end;
$$;
revoke all on function public._app_feedback_guard() from public, anon, authenticated;

drop trigger if exists app_events_guard on public.app_events;
create trigger app_events_guard before insert on public.app_events
  for each row execute function public._app_events_guard();

drop trigger if exists app_feedback_guard on public.app_feedback;
create trigger app_feedback_guard before insert on public.app_feedback
  for each row execute function public._app_feedback_guard();

-- Nightly clean-up. Returns how many usage rows it deleted.
create or replace function public.prune_app_events()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.app_events
  where (kind = 'event' and created_at < now() - interval '90 days')
     or (kind = 'error' and created_at < now() - interval '30 days');
  get diagnostics v_deleted = row_count;
  delete from public.app_ingest_daily where day < current_date - 7;
  return v_deleted;
end;
$$;
revoke all on function public.prune_app_events() from public, anon, authenticated;

-- Schedule it with pg_cron where the database has it (Supabase does; a plain test database may not).
-- Without it, run `select public.prune_app_events();` in the SQL editor now and then.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('wayfare-prune-app-events', '17 3 * * *', 'select public.prune_app_events()');
    exception when others then
      raise notice 'pg_cron not scheduled (%): run select public.prune_app_events() by hand', sqlerrm;
    end;
  end if;
end;
$$;
