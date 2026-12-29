-- Security round 2 (audit of 26 Dec 2026).
set client_min_messages = warning;
--
-- 1. Only the journey's own photos can be in its public story. Before, any account could add a photo
--    row to its own journey that pointed at a moment in someone else's journey (the story page's data
--    holds the moments' ids), and that photo then showed in the other person's public story and cover.
-- 2. A crew admin can't point someone else's photo row at another of that person's files.
-- 3. Crew (shared journeys) is off in the app until it launches, so it's off here too: anyone could
--    add a traveller to a journey by username, without asking, and then read their profile.
-- 4. A story link that was stopped, by its owner or by a moderator, stays stopped: an older edit sent
--    later by a second phone turned it on again. Starting to share always makes a new link id.
-- 5. A moderator who turns a story off can also remove its public picture (the wide link card).
-- 6. A suspension lasts 100 years instead of "infinity", a date the sign-in server can't read.
-- 7. No profile photo can be saved for an account that no longer exists (as for journal photos,
--    20261226090000_no_uploads_after_account_deleted.sql).

-- =============================================================================================
-- 1. Photos stay with their own journey
-- =============================================================================================
create or replace function public._photo_with_its_moment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Your own moment may be in another of your journeys: two everyday journals that became one leave
  -- the photos' trip_id behind. A moment that isn't there at all is refused by the foreign key.
  if new.entry_id is not null and exists (
    select 1 from public.entries e
    where e.id = new.entry_id and e.trip_id <> new.trip_id and e.user_id <> new.user_id
  ) then
    raise exception 'That moment is in someone else''s journey' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public._photo_with_its_moment() from public, anon, authenticated;

drop trigger if exists entry_media_with_its_moment on public.entry_media;
create trigger entry_media_with_its_moment
  before insert or update of entry_id, trip_id on public.entry_media
  for each row execute function public._photo_with_its_moment();

-- The story's readers only take photos (never voice notes or clips) of this journey.
create or replace function public.story_cover(p_trip_id uuid, p_layout jsonb)
returns json
language sql
stable
security definer
set search_path to 'public'
as $function$
  with photos as (
    select m.id, m.storage_path, e.recorded_at, m.created_at
    from public.entry_media m
    join public.entries e on e.id = m.entry_id
    where e.trip_id = p_trip_id
      and m.trip_id = p_trip_id
      and m.storage_path is not null
      and coalesce(m.mime_type, 'image/jpeg') like 'image/%'
  ),
  chosen as (
    -- The photos picked in the app, in the order picked (ones deleted since are skipped).
    select coalesce(array_agg(p.storage_path order by x.ord), '{}') as a
    from jsonb_array_elements_text(case when jsonb_typeof(p_layout->'media') = 'array' then p_layout->'media' else '[]'::jsonb end)
      with ordinality as x(id, ord)
    join photos p on p.id::text = x.id
  ),
  picked_for_you as (
    -- The first photo of each day, in date order, then the rest in order.
    select coalesce(array_agg(storage_path order by first_of_day desc, recorded_at, created_at), '{}') as a
    from (
      select storage_path, recorded_at, created_at,
        row_number() over (partition by (recorded_at at time zone 'UTC')::date order by recorded_at, created_at) = 1 as first_of_day
      from photos
    ) s
  ),
  pick as (
    select
      case coalesce(p_layout->>'style', 'auto')
        when 'photo' then case when cardinality(c.a) > 0 then c.a[1:1] else u.a[1:1] end
        when 'collage' then case when cardinality(c.a) >= 2 then c.a[1:5] else u.a[1:5] end
        else u.a[1:5]
      end as paths,
      (select count(*) from photos) as total
    from chosen c, picked_for_you u
  )
  select json_build_object(
    'style', case when cardinality(paths) >= 2 then 'collage' else 'photo' end,
    'photos', to_json(paths),
    'total', total
  )
  from pick;
$function$;
revoke all on function public.story_cover(uuid, jsonb) from public, anon, authenticated;

create or replace function public.get_trip_story(p_share_id text)
returns json
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  result json;
begin
  if p_share_id is null or length(p_share_id) < 8 then
    return null;
  end if;
  select json_build_object(
    'trip', json_build_object(
      'title', t.title,
      'destination', t.destination,
      'trip_type', t.trip_type,
      'starts_on', t.starts_on,
      'ends_on', t.ends_on
    ),
    'author', coalesce(nullif(split_part(coalesce(p.display_name, ''), ' ', 1), ''), 'A Wayfare traveller'),
    'cover', public.story_cover(t.id, t.cover_layout),
    'moments', coalesce((
      select json_agg(json_build_object(
          'id', e.id,
          'recorded_at', e.recorded_at,
          'body', e.body,
          'mood', e.mood,
          'place_name', e.place_name,
          'photos', coalesce((
            select json_agg(m.storage_path order by m.created_at)
            from public.entry_media m
            where m.entry_id = e.id
              and m.trip_id = t.id
              and m.storage_path is not null
              and coalesce(m.mime_type, 'image/jpeg') like 'image/%'
          ), '[]'::json)
        ) order by e.recorded_at asc)
      from public.entries e
      where e.trip_id = t.id
    ), '[]'::json)
  )
  into result
  from public.trips t
  join public.profiles p on p.id = t.user_id
  where t.share_id = p_share_id
    and t.visibility = 'link'
    and t.trip_type <> 'everyday'
  limit 1;
  return result;
end;
$function$;

create or replace function public.get_story_meta(p_share_id text)
returns json
language sql
stable
security definer
set search_path to 'public'
as $function$
  select json_build_object(
    'title', t.title,
    'destination', t.destination,
    'starts_on', t.starts_on,
    'ends_on', t.ends_on,
    'author', coalesce(nullif(split_part(coalesce(p.display_name, ''), ' ', 1), ''), 'A Wayfare traveller'),
    'moments', (select count(*) from public.entries e where e.trip_id = t.id),
    'photos', (
      select count(*) from public.entry_media m join public.entries e on e.id = m.entry_id
      where e.trip_id = t.id and m.trip_id = t.id and m.storage_path is not null
        and coalesce(m.mime_type, 'image/jpeg') like 'image/%'
    ),
    'card', (
      select o.name || '?v=' || extract(epoch from coalesce(o.updated_at, o.created_at))::bigint
      from storage.objects o
      where o.bucket_id = 'story-cards' and o.name = t.share_id || '.jpg'
    )
  )
  from public.trips t
  join public.profiles p on p.id = t.user_id
  where p_share_id is not null and length(p_share_id) >= 8
    and t.share_id = p_share_id
    and t.visibility = 'link'
    and t.trip_type <> 'everyday'
  limit 1;
$function$;

-- =============================================================================================
-- 2. Someone else's photo row keeps its file
-- =============================================================================================
create or replace function public._keep_photo_file()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and old.user_id is distinct from auth.uid() then
    new.storage_path := old.storage_path;
    new.mime_type := old.mime_type;
  end if;
  return new;
end;
$$;
revoke all on function public._keep_photo_file() from public, anon, authenticated;

drop trigger if exists entry_media_keep_file on public.entry_media;
create trigger entry_media_keep_file
  before update on public.entry_media
  for each row execute function public._keep_photo_file();

-- =============================================================================================
-- 3. Crew is off until it launches
--    A later migration grants these again, once people are asked before they are added. Reading and
--    leaving a shared journey keep working (trip_people, my_trip_shares, trip_members_delete).
-- =============================================================================================
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('add_trip_member', 'find_traveller', 'create_trip_invite', 'preview_trip_invite', 'accept_trip_invite')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- =============================================================================================
-- 4. A stopped story link stays stopped
-- =============================================================================================
create or replace function public._stopped_link_stays_stopped()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.visibility = 'link' and old.visibility is distinct from 'link'
     and old.share_id is not null and new.share_id = old.share_id then
    new.visibility := old.visibility;
    -- Not the time that phone sent, so it takes the journey back from the cloud and shows the link as off.
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public._stopped_link_stays_stopped() from public, anon, authenticated;

drop trigger if exists trips_stopped_link_stays_stopped on public.trips;
create trigger trips_stopped_link_stays_stopped
  before update on public.trips
  for each row execute function public._stopped_link_stays_stopped();

-- A moderator's stop keeps the link's id on the journey: the rule above needs it, and so does
-- removing the link's picture.
create or replace function public.admin_disable_story(p_share_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
begin
  perform public._require_admin();
  update public.trips
     set visibility = 'private', updated_at = now()
   where share_id = p_share_id and visibility = 'link'
  returning title into v_title;
  if v_title is null then
    raise exception 'No story with that link' using errcode = 'P0002';
  end if;
  return v_title;
end;
$$;
revoke all on function public.admin_disable_story(text) from public, anon;
grant execute on function public.admin_disable_story(text) to authenticated;

-- =============================================================================================
-- 5. Moderators can remove a story's public picture (storage needs both rules for a delete)
-- =============================================================================================
drop policy if exists "story cards: moderator reads" on storage.objects;
create policy "story cards: moderator reads" on storage.objects for select to authenticated
using (bucket_id = 'story-cards' and (select public.is_admin()));

drop policy if exists "story cards: moderator removes" on storage.objects;
create policy "story cards: moderator removes" on storage.objects for delete to authenticated
using (bucket_id = 'story-cards' and (select public.is_admin()));

-- =============================================================================================
-- 6. Suspending: a date the sign-in server can read, and never by accident
-- =============================================================================================
create or replace function public.admin_set_suspended(p_user uuid, p_suspended boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  if p_suspended is null then
    raise exception 'Say whether to suspend or not' using errcode = '22023';
  end if;
  if p_user = auth.uid() or exists (select 1 from public.admin_users a where a.user_id = p_user) then
    raise exception 'Admins can''t be suspended here' using errcode = '42501';
  end if;
  update auth.users set banned_until = case when p_suspended then now() + interval '100 years' else null end where id = p_user;
  if not found then
    raise exception 'No such user' using errcode = 'P0002';
  end if;
end;
$$;

-- =============================================================================================
-- 7. Profile photos only for accounts that exist
-- =============================================================================================
drop policy if exists social_media_insert_own on storage.objects;
create policy social_media_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id in ('avatars', 'post-media')
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );
drop policy if exists social_media_update_own on storage.objects;
create policy social_media_update_own on storage.objects for update to authenticated
  using (bucket_id in ('avatars', 'post-media') and (select auth.uid())::text = (storage.foldername(name))[1])
  with check (
    bucket_id in ('avatars', 'post-media')
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );
