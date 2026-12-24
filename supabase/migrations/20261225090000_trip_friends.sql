-- Trip friends: someone who was on the trip adds their own moments to a shared journey.
--
-- How it works
--   * The trip link page looks as it always did. The owner can switch on "Trip friends can add"
--     (trips.friends_can_ask, off by default). Only then does the page show one quiet line at its end.
--   * A friend signs in with Google on the page and asks once (request_trip_edit). The owner sees the
--     request in the app and taps Allow or Not now (decide_trip_edit). Not now sticks: the same account
--     cannot ask that trip again. The owner can also add someone by username (add_trip_member, 'editor').
--   * An allowed friend has the new 'editor' role: they read the journey's moments and photos (the same
--     as the public page) and add, change or delete only their own moments and photos. They never see
--     the budget, the plan, the notes, the packing list, the route or who else is in the journey.
--   * Everything is enforced here, in row-level security and the RPCs, not only on the page.
--
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- The new role and the owner's switch
-- ---------------------------------------------------------------------------
alter table public.trip_members drop constraint if exists trip_members_role_check;
alter table public.trip_members
  add constraint trip_members_role_check check (role in ('admin', 'member', 'editor'));

alter table public.trips add column if not exists friends_can_ask boolean not null default false;

-- ---------------------------------------------------------------------------
-- Requests: one row per person per journey. 'declined' rows stay, so Not now sticks.
-- ---------------------------------------------------------------------------
create table if not exists public.trip_edit_requests (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (trip_id, user_id)
);
create index if not exists trip_edit_requests_user_idx on public.trip_edit_requests (user_id);
create index if not exists trip_edit_requests_pending_idx on public.trip_edit_requests (trip_id) where status = 'pending';

alter table public.trip_edit_requests enable row level security;
revoke all on public.trip_edit_requests from anon, authenticated;
grant select on public.trip_edit_requests to authenticated;
drop policy if exists trip_edit_requests_read on public.trip_edit_requests;
create policy trip_edit_requests_read on public.trip_edit_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or public.trip_role(trip_id) in ('owner', 'admin'));

-- ---------------------------------------------------------------------------
-- What an editor may read and change
-- ---------------------------------------------------------------------------
-- Moments and their photos: everyone in the journey reads them (an editor sees the same as the public
-- page); owner and admins change any; an editor adds and changes only their own.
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
         with check (user_id = (select auth.uid()) and public.trip_role(trip_id) in ('owner', 'admin', 'editor'))$f$,
      t || '_insert', t);
    execute format(
      $f$create policy %I on public.%I for update to authenticated
         using (public.trip_role(trip_id) in ('owner', 'admin')
                or (public.trip_role(trip_id) = 'editor' and user_id = (select auth.uid())))
         with check (public.trip_role(trip_id) in ('owner', 'admin')
                or (public.trip_role(trip_id) = 'editor' and user_id = (select auth.uid())))$f$,
      t || '_update', t);
    execute format(
      $f$create policy %I on public.%I for delete to authenticated
         using (public.trip_role(trip_id) in ('owner', 'admin')
                or (public.trip_role(trip_id) = 'editor' and user_id = (select auth.uid())))$f$,
      t || '_delete', t);
  end loop;
end $$;

-- Money and the plan: an editor neither reads nor adds them.
do $$
declare
  t text;
begin
  foreach t in array array['expenses', 'itinerary_items'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      $f$create policy %I on public.%I for select to authenticated
         using (public.trip_role(trip_id) in ('owner', 'admin', 'member'))$f$,
      t || '_select', t);
  end loop;
end $$;

-- The journey row holds the notes (Wi-Fi passwords, addresses) and the budget: not for editors.
drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips
  for select to authenticated
  using (user_id = (select auth.uid()) or public.trip_role(id) in ('admin', 'member'));

-- Packing lists stay personal, and an editor has no packing list in someone else's journey.
drop policy if exists packing_own on public.packing_items;
create policy packing_own on public.packing_items
  for all to authenticated
  using (user_id = (select auth.uid()) and public.trip_role(trip_id) in ('owner', 'admin', 'member'))
  with check (user_id = (select auth.uid()) and public.trip_role(trip_id) in ('owner', 'admin', 'member'));

-- Who else is in the journey: not for editors (they see only themselves).
drop policy if exists trip_members_select on public.trip_members;
create policy trip_members_select on public.trip_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.trip_role(trip_id) in ('owner', 'admin', 'member'));

-- A photo in storage: readable by people in the journey who may see moments (editors included).
-- (entry_media_storage_select_member already checks trip_role() is not null; unchanged.)

-- Too many moments from one editor (a runaway script or a bad actor) stop at a sensible limit.
create or replace function public._editor_limits()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if coalesce(public.trip_role(new.trip_id), '') <> 'editor' then
    return new;
  end if;
  if tg_table_name = 'entries' then
    if (select count(*) from public.entries e
        where e.trip_id = new.trip_id and e.user_id = new.user_id and e.created_at > now() - interval '1 hour') >= 30 then
      raise exception 'You added a lot just now. Try again in a little while.' using errcode = 'P0001';
    end if;
    if (select count(*) from public.entries e where e.trip_id = new.trip_id and e.user_id = new.user_id) >= 300 then
      raise exception 'You have added the most moments one friend can add to this journey.' using errcode = 'P0001';
    end if;
  else
    if (select count(*) from public.entry_media m
        where m.trip_id = new.trip_id and m.user_id = new.user_id and m.created_at > now() - interval '1 hour') >= 60 then
      raise exception 'You added a lot of photos just now. Try again in a little while.' using errcode = 'P0001';
    end if;
    if (select count(*) from public.entry_media m where m.entry_id = new.entry_id) >= 10 then
      raise exception 'A moment can have up to 10 photos.' using errcode = 'P0001';
    end if;
    if coalesce(new.mime_type, '') not like 'image/%' then
      raise exception 'Only photos can be added from the web.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists entries_editor_limits on public.entries;
create trigger entries_editor_limits before insert on public.entries
  for each row execute function public._editor_limits();
drop trigger if exists entry_media_editor_limits on public.entry_media;
create trigger entry_media_editor_limits before insert on public.entry_media
  for each row execute function public._editor_limits();

-- Removing a friend is the owner's answer too: they can't simply ask again from the same account.
create or replace function public._editor_removed()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if old.role = 'editor' and auth.uid() is distinct from old.user_id
     and exists (select 1 from public.trips t where t.id = old.trip_id)
     and exists (select 1 from public.profiles p where p.id = old.user_id) then
    insert into public.trip_edit_requests (trip_id, user_id, status, decided_at)
    values (old.trip_id, old.user_id, 'declined', now())
    on conflict (trip_id, user_id) do update set status = 'declined', decided_at = now();
  end if;
  return old;
end;
$function$;
drop trigger if exists trip_members_editor_removed on public.trip_members;
create trigger trip_members_editor_removed after delete on public.trip_members
  for each row execute function public._editor_removed();

-- ---------------------------------------------------------------------------
-- Adding by username: the owner or an admin may now add someone as an editor.
-- ---------------------------------------------------------------------------
create or replace function public.add_trip_member(p_trip uuid, p_username text, p_role text)
returns table (user_id uuid, username text, display_name text, avatar_path text, role text)
language plpgsql
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_handle text := lower(trim(both '@' from trim(coalesce(p_username, ''))));
  v_owner uuid;
  v_target public.profiles%rowtype;
begin
  if v_me is null then
    raise exception 'Sign in to share a journey' using errcode = '28000';
  end if;
  if p_role is null or p_role not in ('admin', 'member', 'editor') then
    raise exception 'Choose admin, member or editor' using errcode = '22023';
  end if;
  if coalesce(public.trip_role(p_trip), '') not in ('owner', 'admin') then
    raise exception 'Only the owner or an admin can add people' using errcode = '42501';
  end if;
  select t.user_id into v_owner from public.trips t where t.id = p_trip;

  select * into v_target from public.profiles p where p.username = v_handle;
  if not found or public._blocked_between(v_me, v_target.id) then
    raise exception 'No traveller with that username' using errcode = 'P0002';
  end if;
  if v_target.id = v_me then
    raise exception 'That is your own username' using errcode = '22023';
  end if;
  if v_target.id = v_owner then
    raise exception 'They started this journey' using errcode = '22023';
  end if;
  if not exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = v_target.id)
     and (select count(*) from public.trip_members m where m.trip_id = p_trip) >= 30 then
    raise exception 'A journey can have up to 30 people' using errcode = 'P0001';
  end if;

  insert into public.trip_members as m (trip_id, user_id, role, added_by)
  values (p_trip, v_target.id, p_role, v_me)
  on conflict (trip_id, user_id) do update set role = excluded.role;
  -- A request from them is answered by adding them.
  delete from public.trip_edit_requests r where r.trip_id = p_trip and r.user_id = v_target.id;

  return query select v_target.id, v_target.username, v_target.display_name, v_target.avatar_path, p_role;
end;
$function$;
revoke all on function public.add_trip_member(uuid, text, text) from public, anon;
grant execute on function public.add_trip_member(uuid, text, text) to authenticated;

-- Everyone in a journey, for the people who may see that (not editors).
create or replace function public.trip_people(p_trip uuid)
returns table (user_id uuid, username text, display_name text, avatar_path text, role text)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select x.user_id, x.username, x.display_name, x.avatar_path, x.role
  from (
    select p.id as user_id, p.username, p.display_name, p.avatar_path, 'owner'::text as role, 0 as rank, t.created_at as since
    from public.trips t join public.profiles p on p.id = t.user_id
    where t.id = p_trip
    union all
    select p.id, p.username, p.display_name, p.avatar_path, m.role,
      case m.role when 'admin' then 1 when 'member' then 2 else 3 end, m.created_at
    from public.trip_members m join public.profiles p on p.id = m.user_id
    where m.trip_id = p_trip
  ) x
  where public.trip_role(p_trip) in ('owner', 'admin', 'member')
  order by x.rank, x.since
$function$;
revoke all on function public.trip_people(uuid) from public, anon;
grant execute on function public.trip_people(uuid) to authenticated;

-- Journeys shared with me, for the app. An editor's journeys are left out: friends add from the web
-- page, and an app that synced the journey would expect to read its notes, money and plan.
create or replace function public.my_trip_shares()
returns table (trip_id uuid, role text, owner_id uuid, owner_username text, owner_name text, people integer)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select m.trip_id, m.role, t.user_id, p.username, p.display_name,
    (select count(*)::int from public.trip_members x where x.trip_id = m.trip_id) + 1
  from public.trip_members m
  join public.trips t on t.id = m.trip_id
  join public.profiles p on p.id = t.user_id
  where m.user_id = auth.uid() and m.role <> 'editor'
  union all
  select t.id, 'owner'::text, t.user_id, null::text, null::text, count(m.user_id)::int + 1
  from public.trips t
  join public.trip_members m on m.trip_id = t.id
  where t.user_id = auth.uid()
  group by t.id, t.user_id
$function$;
revoke all on function public.my_trip_shares() from public, anon;
grant execute on function public.my_trip_shares() to authenticated;

-- ---------------------------------------------------------------------------
-- The trip link page
-- ---------------------------------------------------------------------------
-- Where the signed-in visitor stands with a shared journey. Null when the link is off (or the
-- journey is gone), so a turned-off link tells nobody anything.
create or replace function public.story_access(p_share_id text)
returns json
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_role text;
  v_req text;
  v_profile public.profiles%rowtype;
begin
  if v_me is null or p_share_id is null or length(p_share_id) < 8 then
    return null;
  end if;
  select * into v_trip from public.trips t
   where t.share_id = p_share_id and t.visibility = 'link' and t.trip_type <> 'everyday'
   limit 1;
  if not found then
    return null;
  end if;
  select * into v_profile from public.profiles where id = v_me;
  if v_trip.user_id = v_me then
    v_role := 'owner';
  else
    select m.role into v_role from public.trip_members m where m.trip_id = v_trip.id and m.user_id = v_me;
  end if;
  select r.status into v_req from public.trip_edit_requests r where r.trip_id = v_trip.id and r.user_id = v_me;
  return json_build_object(
    'trip_id', case when v_role in ('owner', 'admin', 'member', 'editor') then v_trip.id end,
    'status', case
      when v_role = 'owner' then 'owner'
      when v_role in ('admin', 'editor') then 'allowed'
      when v_role = 'member' then 'member'
      when public._blocked_between(v_me, v_trip.user_id) then 'none'
      when v_req = 'pending' then 'pending'
      when v_req = 'declined' then 'declined'
      else 'none' end,
    'can_ask', v_trip.friends_can_ask and v_role is null and v_req is null
      and not public._blocked_between(v_me, v_trip.user_id),
    'username', v_profile.username,
    'display_name', v_profile.display_name
  );
end;
$function$;
revoke all on function public.story_access(text) from public, anon;
grant execute on function public.story_access(text) to authenticated;

-- A friend asks to add to a shared journey. Answers with where they stand afterwards:
-- 'pending', 'allowed', 'declined', 'owner', 'closed' (link or switch off, or blocked) or 'full'.
create or replace function public.request_trip_edit(p_share_id text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_role text;
  v_req text;
begin
  if v_me is null then
    raise exception 'Sign in to ask' using errcode = '28000';
  end if;
  select * into v_trip from public.trips t
   where t.share_id = p_share_id and t.visibility = 'link' and t.trip_type <> 'everyday'
   limit 1
   for update;
  if not found then
    return 'closed';
  end if;
  if v_trip.user_id = v_me then
    return 'owner';
  end if;
  select m.role into v_role from public.trip_members m where m.trip_id = v_trip.id and m.user_id = v_me;
  if v_role is not null then
    return 'allowed';
  end if;
  select r.status into v_req from public.trip_edit_requests r where r.trip_id = v_trip.id and r.user_id = v_me;
  if v_req is not null then
    return v_req;  -- asking twice changes nothing; Not now sticks
  end if;
  if not v_trip.friends_can_ask or public._blocked_between(v_me, v_trip.user_id) then
    return 'closed';
  end if;
  -- One journey can't be flooded: at most 20 waiting requests at a time.
  if (select count(*) from public.trip_edit_requests r where r.trip_id = v_trip.id and r.status = 'pending') >= 20 then
    return 'full';
  end if;
  insert into public.trip_edit_requests (trip_id, user_id) values (v_trip.id, v_me)
  on conflict (trip_id, user_id) do nothing;
  return 'pending';
end;
$function$;
revoke all on function public.request_trip_edit(text) from public, anon;
grant execute on function public.request_trip_edit(text) to authenticated;

-- The owner's view of a journey's friends: the switch, waiting requests and who can add.
create or replace function public.trip_friends(p_trip uuid)
returns json
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if coalesce(public.trip_role(p_trip), '') not in ('owner', 'admin') then
    raise exception 'Only the owner or an admin can see this' using errcode = '42501';
  end if;
  return json_build_object(
    'can_ask', (select t.friends_can_ask from public.trips t where t.id = p_trip),
    'requests', coalesce((
      select json_agg(json_build_object('user_id', p.id, 'username', p.username, 'display_name', p.display_name,
               'avatar_path', p.avatar_path, 'asked_at', r.created_at) order by r.created_at)
      from public.trip_edit_requests r join public.profiles p on p.id = r.user_id
      where r.trip_id = p_trip and r.status = 'pending'
    ), '[]'::json),
    'editors', coalesce((
      select json_agg(json_build_object('user_id', p.id, 'username', p.username, 'display_name', p.display_name,
               'avatar_path', p.avatar_path) order by m.created_at)
      from public.trip_members m join public.profiles p on p.id = m.user_id
      where m.trip_id = p_trip and m.role = 'editor'
    ), '[]'::json)
  );
end;
$function$;
revoke all on function public.trip_friends(uuid) from public, anon;
grant execute on function public.trip_friends(uuid) to authenticated;

-- The owner's switch. Turning it off keeps allowed friends and leaves waiting requests to answer.
create or replace function public.set_trip_friends_can_ask(p_trip uuid, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if coalesce(public.trip_role(p_trip), '') <> 'owner' then
    raise exception 'Only the owner can change this' using errcode = '42501';
  end if;
  update public.trips set friends_can_ask = coalesce(p_on, false) where id = p_trip;
  return coalesce(p_on, false);
end;
$function$;
revoke all on function public.set_trip_friends_can_ask(uuid, boolean) from public, anon;
grant execute on function public.set_trip_friends_can_ask(uuid, boolean) to authenticated;

-- Allow or Not now. Allow makes them an editor; Not now keeps the request as declined so they
-- can't ask again. Answering a request that is no longer waiting does nothing.
create or replace function public.decide_trip_edit(p_trip uuid, p_user uuid, p_allow boolean)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_status text;
begin
  if coalesce(public.trip_role(p_trip), '') not in ('owner', 'admin') then
    raise exception 'Only the owner or an admin can answer' using errcode = '42501';
  end if;
  select r.status into v_status from public.trip_edit_requests r
   where r.trip_id = p_trip and r.user_id = p_user for update;
  if v_status is distinct from 'pending' then
    return coalesce(v_status, 'gone');
  end if;
  if p_allow then
    if (select count(*) from public.trip_members m where m.trip_id = p_trip) >= 30 then
      raise exception 'A journey can have up to 30 people' using errcode = 'P0001';
    end if;
    insert into public.trip_members (trip_id, user_id, role, added_by)
    values (p_trip, p_user, 'editor', auth.uid())
    on conflict (trip_id, user_id) do nothing;
    delete from public.trip_edit_requests where trip_id = p_trip and user_id = p_user;
    return 'allowed';
  end if;
  update public.trip_edit_requests set status = 'declined', decided_at = now()
   where trip_id = p_trip and user_id = p_user;
  return 'declined';
end;
$function$;
revoke all on function public.decide_trip_edit(uuid, uuid, boolean) from public, anon;
grant execute on function public.decide_trip_edit(uuid, uuid, boolean) to authenticated;

-- The public page: whose moment each one is (first name, only for friends' moments) and whether the
-- quiet line shows. Everything else as before.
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
    'friends_can_ask', t.friends_can_ask,
    'moments', coalesce((
      select json_agg(json_build_object(
          'id', e.id,
          'recorded_at', e.recorded_at,
          'body', e.body,
          'mood', e.mood,
          'place_name', e.place_name,
          'by', case when e.user_id <> t.user_id then (
            select coalesce(nullif(split_part(coalesce(fp.display_name, ''), ' ', 1), ''), 'A friend')
            from public.profiles fp where fp.id = e.user_id) end,
          'photos', coalesce((
            select json_agg(m.storage_path order by m.created_at)
            from public.entry_media m
            where m.entry_id = e.id and m.storage_path is not null and coalesce(m.mime_type, '') not like 'audio%'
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
