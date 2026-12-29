-- A live-location link that has ended keeps no position.
--   * Stopping a link moves expires_at to now: the trigger clears its last position at that moment, whatever
--     the app version. (get_live_share already hid it from the link's page.)
--   * A link that ran out by itself, and every ended link, is deleted by the nightly clean-up a day after it
--     ended, when its page stops saying "sharing ended" (get_live_share's one-day window).
-- Safe to run more than once.

create or replace function public.on_live_share_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  if new.expires_at <= now() then
    new.latitude := null;
    new.longitude := null;
    new.accuracy_m := null;
  end if;
  return new;
end;
$$;

-- Links that ended before this migration. (The trigger clears the position.)
update public.live_shares set expires_at = expires_at where expires_at <= now() and latitude is not null;

-- The nightly clean-up (scheduled in 20261202090000_app_ingest_limits.sql) also deletes ended links.
-- Returns how many usage rows it deleted, as before.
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
  delete from public.live_shares where expires_at < now() - interval '1 day';
  return v_deleted;
end;
$$;
revoke all on function public.prune_app_events() from public, anon, authenticated;
