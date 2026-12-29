-- Trip Partners, corrections after a full test (20261229120000_trip_partners.sql).
set client_min_messages = warning;
--
-- The app saves everything as "insert, or update when it is there already". The database runs the rules for
-- adding on every such save, so a partner's correction counted as adding something new:
--   1. While the owner had paused adding, or 7 days after the trip, no correction of one's own moment got
--      through, and the phone kept trying for good. Same for a partner with 300 moments, and for the tenth
--      photo of a moment when it was sent again after a lost reply.
--   2. Voice notes counted as photos: ten photos and one voice note was one too many. And 60 photos an hour
--      was less than the 30 moments of 10 photos the same rules allow.
--   3. A moment the owner had taken out came back when its writer's phone sent an older change.
-- And three promises were kept by the app only, or not for people who had left:
--   4. The owner could change or delete a partner's moment through the server (an older app does).
--   5. A former partner's moments that stayed in the trip could be changed by the owner, could not be taken
--      out, and were lost when the trip was deleted.
--   6. A partner could put a photo into someone else's moment.
--   7. When the last partner had left, the moments that stayed were not fetched any more: an owner's new
--      phone never showed them.
--
-- Safe to re-run. Changes nothing for journeys without Trip Partners.

-- ---------------------------------------------------------------------------
-- Whose words are they
-- ---------------------------------------------------------------------------
-- True for a moment in someone's journey written by a Trip Partner, also one who has left or was removed:
-- its writer is neither the journey's owner nor its crew.
create or replace function public._wrote_as_partner(p_trip uuid, p_author uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.trips t where t.id = p_trip and t.user_id <> p_author)
     and not exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = p_author and m.role in ('admin', 'member'))
$$;
revoke all on function public._wrote_as_partner(uuid, uuid) from public, anon;
grant execute on function public._wrote_as_partner(uuid, uuid) to authenticated;

-- Whether this moment or photo is in the cloud already and mine: saving it again is a correction.
create or replace function public._mine_already(p_table text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_table
    when 'entries' then exists (select 1 from public.entries e where e.id = p_id and e.user_id = auth.uid())
    when 'entry_media' then exists (select 1 from public.entry_media m where m.id = p_id and m.user_id = auth.uid())
    else false
  end
$$;
revoke all on function public._mine_already(text, uuid) from public, anon;
grant execute on function public._mine_already(text, uuid) to authenticated;

-- The words of a moment go up first and its photos follow, on a slow connection much later. When the owner
-- closes adding in between, the photos of a moment that made it in time still arrive (for two days).
create or replace function public._photo_of_new_moment(p_entry uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.entries e
    where e.id = p_entry and e.user_id = auth.uid() and e.created_at > now() - interval '2 days')
$$;
revoke all on function public._photo_of_new_moment(uuid) from public, anon;
grant execute on function public._photo_of_new_moment(uuid) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['entries', 'entry_media'] loop
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      $f$create policy %I on public.%I for insert to authenticated
         with check (user_id = (select auth.uid())
           and (public.trip_role(trip_id) in ('owner', 'admin')
                or (public.trip_role(trip_id) = 'partner'
                    and (public._partners_can_add(trip_id) or public._mine_already(%L, id)%s))))$f$,
      t || '_insert', t, t, case when t = 'entry_media' then ' or public._photo_of_new_moment(entry_id)' else '' end);
    -- The owner and admins change any moment but a partner's; everyone in the journey may change their own.
    execute format(
      $f$create policy %I on public.%I for update to authenticated
         using ((public.trip_role(trip_id) in ('owner', 'admin') and not public._wrote_as_partner(trip_id, user_id))
                or (public.trip_role(trip_id) = 'partner' and user_id = (select auth.uid())))
         with check ((public.trip_role(trip_id) in ('owner', 'admin') and not public._wrote_as_partner(trip_id, user_id))
                or (public.trip_role(trip_id) = 'partner' and user_id = (select auth.uid())))$f$,
      t || '_update', t);
    execute format(
      $f$create policy %I on public.%I for delete to authenticated
         using ((public.trip_role(trip_id) in ('owner', 'admin') and not public._wrote_as_partner(trip_id, user_id))
                or (public.trip_role(trip_id) = 'partner' and user_id = (select auth.uid())))$f$,
      t || '_delete', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Limits count what is new
-- ---------------------------------------------------------------------------
create or replace function public._partner_limits()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if coalesce(public.trip_role(new.trip_id), '') <> 'partner' then
    return new;
  end if;
  if tg_table_name = 'entries' then
    if public._mine_already('entries', new.id) then
      return new;
    end if;
    if (select count(*) from public.entries e
        where e.trip_id = new.trip_id and e.user_id = new.user_id and e.created_at > now() - interval '1 hour') >= 30 then
      raise exception 'You added a lot just now. Try again in a little while.' using errcode = 'P0001';
    end if;
    if (select count(*) from public.entries e where e.trip_id = new.trip_id and e.user_id = new.user_id) >= 300 then
      raise exception 'You have added the most moments one partner can add to this trip.' using errcode = 'P0001';
    end if;
  else
    if coalesce(new.mime_type, '') not like 'image/%' and coalesce(new.mime_type, '') not like 'audio/%' then
      raise exception 'Trip Partners add photos and voice notes only.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.entries e where e.id = new.entry_id and e.user_id = new.user_id) then
      raise exception 'Trip Partners add photos to their own moments only.' using errcode = '42501';
    end if;
    if public._mine_already('entry_media', new.id) then
      return new;
    end if;
    -- 30 moments an hour with 10 photos each.
    if (select count(*) from public.entry_media m
        where m.trip_id = new.trip_id and m.user_id = new.user_id and m.created_at > now() - interval '1 hour') >= 300 then
      raise exception 'You added a lot of photos just now. Try again in a little while.' using errcode = 'P0001';
    end if;
    if new.mime_type like 'image/%' and (select count(*) from public.entry_media m
        where m.entry_id = new.entry_id and coalesce(m.mime_type, 'image/') like 'image/%') >= 10 then
      raise exception 'A moment can have up to 10 photos.' using errcode = 'P0001';
    end if;
    if new.mime_type like 'audio/%' and (select count(*) from public.entry_media m
        where m.entry_id = new.entry_id and m.mime_type like 'audio/%') >= 5 then
      raise exception 'A moment can have up to 5 voice notes.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public._partner_limits() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- What was taken out stays out
-- ---------------------------------------------------------------------------
-- A partner writes moments in a journey; they never move one in from elsewhere (the app has no such thing).
-- An older change from their phone still names the journey the moment was taken out of: the words are kept,
-- the moment stays where it is, and the new time makes that phone read where that is.
create or replace function public._partner_rows_stay()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip uuid;
begin
  if coalesce(public.trip_role(new.trip_id), '') <> 'partner' then
    return new;
  end if;
  if tg_table_name = 'entries' then
    v_trip := old.trip_id;
  else
    -- A photo goes where its moment is.
    select e.trip_id into v_trip from public.entries e where e.id = new.entry_id and e.user_id = new.user_id;
  end if;
  if v_trip is not null and v_trip <> new.trip_id then
    new.trip_id := v_trip;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public._partner_rows_stay() from public, anon, authenticated;
drop trigger if exists entries_partner_stays on public.entries;
create trigger entries_partner_stays before update of trip_id on public.entries
  for each row execute function public._partner_rows_stay();
drop trigger if exists entry_media_partner_stays on public.entry_media;
create trigger entry_media_partner_stays before insert or update of trip_id, entry_id on public.entry_media
  for each row execute function public._partner_rows_stay();

-- ---------------------------------------------------------------------------
-- Former partners' moments are theirs too
-- ---------------------------------------------------------------------------
create or replace function public._partners_keep_moments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
begin
  for p in
    select distinct e.user_id from public.entries e
    where e.trip_id = old.id and e.user_id <> old.user_id and public._wrote_as_partner(old.id, e.user_id)
  loop
    perform public._move_to_partner_journal(old.id, p.user_id);
  end loop;
  return old;
end;
$$;
revoke all on function public._partners_keep_moments() from public, anon, authenticated;

create or replace function public.take_out_partner_moment(p_entry uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.entries%rowtype;
begin
  select * into v_entry from public.entries e where e.id = p_entry;
  if v_entry.id is null or not exists (select 1 from public.trips t where t.id = v_entry.trip_id and t.user_id = auth.uid()) then
    raise exception 'Only the trip''s owner can do that' using errcode = '42501';
  end if;
  if not public._wrote_as_partner(v_entry.trip_id, v_entry.user_id) then
    raise exception 'Only a Trip Partner''s moment can be taken out' using errcode = '22023';
  end if;
  perform public._move_to_partner_journal(v_entry.trip_id, v_entry.user_id, p_entry);
end;
$$;

-- ---------------------------------------------------------------------------
-- My journeys that nobody else is in now, but that hold moments of people who left
-- ---------------------------------------------------------------------------
-- my_trip_shares lists journeys with people in them, and a phone fetches other people's moments only for
-- those. These need fetching too.
create or replace function public.my_trips_with_left_moments()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select t.id from public.trips t
  where t.user_id = auth.uid()
    and not exists (select 1 from public.trip_members m where m.trip_id = t.id)
    and exists (select 1 from public.entries e where e.trip_id = t.id and e.user_id <> t.user_id)
$$;
revoke all on function public.my_trips_with_left_moments() from public, anon;
grant execute on function public.my_trips_with_left_moments() to authenticated;
