-- Trip Partners: people from the trip add their own moments to someone's journey, from their own Wayfare.
set client_min_messages = warning;
--
-- How it works
--   * Only the journey's owner invites, by exact username. Nobody is added without saying yes: the invite
--     waits in the invitee's app with Accept and Decline, and ends by itself after 14 days.
--   * A partner reads the journey's moments and photos and who else is in it, and adds moments with
--     words, photos, voice notes, mood and place. They change or delete only their own. They never read the budget,
--     notes, plan, route or packing list, and never change the journey's details.
--   * Nothing a partner wrote is lost because of something the owner did: when the owner takes one of their
--     moments out, removes them and takes their moments out, or deletes the journey, the partner's moments
--     move into the partner's own everyday journal. Only the partner deletes their own moments.
--   * Limits: 10 partners a journey (waiting invites count), 20 invites a day from one person, 30 moments an
--     hour and 300 a journey from one partner, 10 photos a moment. After the owner marks the journey
--     complete, partners can still add for 7 days. The owner can pause adding without removing anyone.
--   * Declining is quiet. The invitee can also stop the owner inviting them again; that person's
--     username then looks unknown to the owner, as it does when someone blocks them.
--   * Everything is enforced here, in row-level security and the functions, not only in the app.
--   * Off until it launches: the functions people call are revoked at the end, like crew (security round 2).
--     tests/partners_on.sql shows the grants that switch it on.
--
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- The partner role, the owner's pause and when a journey was completed
-- ---------------------------------------------------------------------------
alter table public.trip_members drop constraint if exists trip_members_role_check;
alter table public.trip_members
  add constraint trip_members_role_check check (role in ('admin', 'member', 'partner'));

alter table public.trips add column if not exists partners_paused boolean not null default false;
alter table public.trips add column if not exists completed_at timestamptz;

create or replace function public._trip_completed_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    new.completed_at := now();
  elsif new.status is distinct from 'completed' then
    new.completed_at := null;
  elsif tg_op = 'UPDATE' and current_user in ('authenticated', 'anon') then
    -- The app can't move the date to keep partners adding longer (server-side code can).
    new.completed_at := old.completed_at;
  end if;
  return new;
end;
$$;
revoke all on function public._trip_completed_at() from public, anon, authenticated;
drop trigger if exists trips_completed_at on public.trips;
create trigger trips_completed_at before insert or update of status, completed_at on public.trips
  for each row execute function public._trip_completed_at();

-- Whether a partner may add to this journey now: not paused, and not completed more than 7 days ago.
create or replace function public._partners_can_add(p_trip uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select not t.partners_paused
       and (t.status is distinct from 'completed' or t.completed_at is null or t.completed_at > now() - interval '7 days')
    from public.trips t where t.id = p_trip), false)
$$;
revoke all on function public._partners_can_add(uuid) from public, anon;
grant execute on function public._partners_can_add(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Invites, and "don't let them invite me again"
-- ---------------------------------------------------------------------------
create table if not exists public.trip_partner_invites (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (trip_id, user_id)
);
create index if not exists trip_partner_invites_user_idx on public.trip_partner_invites (user_id) where status = 'pending';
create index if not exists trip_partner_invites_by_idx on public.trip_partner_invites (invited_by, created_at);

-- Every invite sent, for the daily limit (an invite that is cancelled or answered still counts that day).
create table if not exists public.trip_partner_invite_log (
  invited_by uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now()
);
create index if not exists trip_partner_invite_log_idx on public.trip_partner_invite_log (invited_by, sent_at);
alter table public.trip_partner_invite_log enable row level security;
revoke all on public.trip_partner_invite_log from anon, authenticated;
alter table public.trip_partner_invites enable row level security;
-- Everything goes through the functions below.
revoke all on public.trip_partner_invites from anon, authenticated;

create table if not exists public.partner_invite_blocks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id)
);
create index if not exists partner_invite_blocks_blocked_idx on public.partner_invite_blocks (blocked_id);
alter table public.partner_invite_blocks enable row level security;
revoke all on public.partner_invite_blocks from anon, authenticated;
-- You see, and can undo, only your own.
grant select, delete on public.partner_invite_blocks to authenticated;
drop policy if exists partner_invite_blocks_own on public.partner_invite_blocks;
create policy partner_invite_blocks_own on public.partner_invite_blocks
  for all to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- What a partner may read and change
-- ---------------------------------------------------------------------------
-- Moments and their photos: everyone in the journey reads them (unchanged). Owner and admins change any.
-- A partner adds their own while adding is open, and changes or deletes only their own.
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
                or (public.trip_role(trip_id) = 'partner' and public._partners_can_add(trip_id))))$f$,
      t || '_insert', t);
    execute format(
      $f$create policy %I on public.%I for update to authenticated
         using (public.trip_role(trip_id) in ('owner', 'admin')
                or (public.trip_role(trip_id) = 'partner' and user_id = (select auth.uid())))
         with check (public.trip_role(trip_id) in ('owner', 'admin')
                or (public.trip_role(trip_id) = 'partner' and user_id = (select auth.uid())))$f$,
      t || '_update', t);
    execute format(
      $f$create policy %I on public.%I for delete to authenticated
         using (public.trip_role(trip_id) in ('owner', 'admin')
                or (public.trip_role(trip_id) = 'partner' and user_id = (select auth.uid())))$f$,
      t || '_delete', t);
  end loop;
end $$;

-- Money and the plan: a partner neither reads nor adds them (adding already needs owner or admin).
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

-- The journey row holds the notes (Wi-Fi passwords, addresses) and the budget: not for partners.
-- They get its title, dates and place from partner_trip_cards() instead.
drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips
  for select to authenticated
  using (user_id = (select auth.uid()) or public.trip_role(id) in ('admin', 'member'));

-- Packing lists stay personal, and a partner keeps none in someone else's journey.
drop policy if exists packing_own on public.packing_items;
create policy packing_own on public.packing_items
  for all to authenticated
  using (user_id = (select auth.uid()) and public.trip_role(trip_id) in ('owner', 'admin', 'member'))
  with check (user_id = (select auth.uid()) and public.trip_role(trip_id) in ('owner', 'admin', 'member'));

-- Too many moments from one partner (a runaway phone or a bad actor) stop at a sensible limit.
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
    if (select count(*) from public.entries e
        where e.trip_id = new.trip_id and e.user_id = new.user_id and e.created_at > now() - interval '1 hour') >= 30 then
      raise exception 'You added a lot just now. Try again in a little while.' using errcode = 'P0001';
    end if;
    if (select count(*) from public.entries e where e.trip_id = new.trip_id and e.user_id = new.user_id) >= 300 then
      raise exception 'You have added the most moments one partner can add to this trip.' using errcode = 'P0001';
    end if;
  else
    if (select count(*) from public.entry_media m
        where m.trip_id = new.trip_id and m.user_id = new.user_id and m.created_at > now() - interval '1 hour') >= 60 then
      raise exception 'You added a lot of photos just now. Try again in a little while.' using errcode = 'P0001';
    end if;
    if (select count(*) from public.entry_media m where m.entry_id = new.entry_id) >= 10 then
      raise exception 'A moment can have up to 10 photos.' using errcode = 'P0001';
    end if;
    if coalesce(new.mime_type, '') not like 'image/%' and coalesce(new.mime_type, '') not like 'audio/%' then
      raise exception 'Trip Partners add photos and voice notes only.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public._partner_limits() from public, anon, authenticated;
drop trigger if exists entries_partner_limits on public.entries;
create trigger entries_partner_limits before insert on public.entries
  for each row execute function public._partner_limits();
drop trigger if exists entry_media_partner_limits on public.entry_media;
create trigger entry_media_partner_limits before insert on public.entry_media
  for each row execute function public._partner_limits();

-- ---------------------------------------------------------------------------
-- Moments move to the partner's own journal
-- ---------------------------------------------------------------------------
-- The partner's everyday journal (the app's private diary for ordinary days), made if they have none in
-- the cloud yet. The app already merges two journals into the one with the lowest id.
create or replace function public._partner_journal(p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select t.id into v_id from public.trips t
  where t.user_id = p_user and t.trip_type = 'everyday'
  order by t.id limit 1;
  if v_id is null then
    insert into public.trips (user_id, title, trip_type, visibility, status)
    values (p_user, 'Everyday journal', 'everyday', 'private', 'active')
    returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public._partner_journal(uuid) from public, anon, authenticated;

-- Moves one person's moments (or one of them) out of a journey into their own journal, with their photos.
-- Returns how many moments moved.
create or replace function public._move_to_partner_journal(p_trip uuid, p_user uuid, p_entry uuid default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_journal uuid;
  v_moved int;
begin
  if not exists (select 1 from public.entries e where e.trip_id = p_trip and e.user_id = p_user
                 and (p_entry is null or e.id = p_entry)) then
    return 0;
  end if;
  v_journal := public._partner_journal(p_user);
  update public.entry_media m set trip_id = v_journal
  where m.trip_id = p_trip and m.entry_id in (
    select e.id from public.entries e where e.trip_id = p_trip and e.user_id = p_user and (p_entry is null or e.id = p_entry));
  update public.entries e set trip_id = v_journal, updated_at = now()
  where e.trip_id = p_trip and e.user_id = p_user and (p_entry is null or e.id = p_entry);
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$$;
revoke all on function public._move_to_partner_journal(uuid, uuid, uuid) from public, anon, authenticated;

-- When a journey is deleted (by its owner, or with the owner's account), its partners keep their moments.
create or replace function public._partners_keep_moments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
begin
  for p in select m.user_id from public.trip_members m where m.trip_id = old.id and m.role = 'partner' loop
    perform public._move_to_partner_journal(old.id, p.user_id);
  end loop;
  return old;
end;
$$;
revoke all on function public._partners_keep_moments() from public, anon, authenticated;
drop trigger if exists trips_partners_keep_moments on public.trips;
create trigger trips_partners_keep_moments before delete on public.trips
  for each row execute function public._partners_keep_moments();

-- ---------------------------------------------------------------------------
-- Inviting
-- ---------------------------------------------------------------------------
-- What would happen if the owner invited this username, without inviting. One status for the app:
--   ok, none (no such traveller, or blocked either way), self, already (in the journey),
--   invited (waiting), later (declined in the last 7 days), full (10 partners), busy (20 invites today),
--   private (the everyday journal), not_owner.
create or replace function public.preview_trip_partner(p_trip uuid, p_username text)
returns table (status text, user_id uuid, username text, display_name text, avatar_path text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_trip public.trips%rowtype;
  v_person public.profiles%rowtype;
  v_invite public.trip_partner_invites%rowtype;
  v_me uuid := auth.uid();
begin
  select * into v_trip from public.trips t where t.id = p_trip;
  if v_me is null or v_trip.id is null or v_trip.user_id <> v_me then
    return query select 'not_owner'::text, null::uuid, null::text, null::text, null::text;
    return;
  end if;
  if v_trip.trip_type = 'everyday' then
    return query select 'private'::text, null::uuid, null::text, null::text, null::text;
    return;
  end if;
  select * into v_person from public.profiles p where p.username = lower(trim(both from ltrim(trim(coalesce(p_username, '')), '@')));
  if v_person.id is null
     or public.blocked_with_me(v_person.id)
     or exists (select 1 from public.partner_invite_blocks b where b.user_id = v_person.id and b.blocked_id = v_me) then
    return query select 'none'::text, null::uuid, null::text, null::text, null::text;
    return;
  end if;
  if v_person.id = v_me then
    return query select 'self'::text, v_person.id, v_person.username, v_person.display_name, v_person.avatar_path;
    return;
  end if;
  if exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = v_person.id) then
    return query select 'already'::text, v_person.id, v_person.username, v_person.display_name, v_person.avatar_path;
    return;
  end if;
  select * into v_invite from public.trip_partner_invites i where i.trip_id = p_trip and i.user_id = v_person.id;
  if v_invite.status = 'pending' and v_invite.created_at > now() - interval '14 days' then
    return query select 'invited'::text, v_person.id, v_person.username, v_person.display_name, v_person.avatar_path;
    return;
  end if;
  if v_invite.status = 'declined' and v_invite.decided_at > now() - interval '7 days' then
    return query select 'later'::text, v_person.id, v_person.username, v_person.display_name, v_person.avatar_path;
    return;
  end if;
  if (select count(*) from public.trip_members m where m.trip_id = p_trip and m.role = 'partner')
     + (select count(*) from public.trip_partner_invites i where i.trip_id = p_trip and i.status = 'pending'
          and i.created_at > now() - interval '14 days') >= 10 then
    return query select 'full'::text, v_person.id, v_person.username, v_person.display_name, v_person.avatar_path;
    return;
  end if;
  if (select count(*) from public.trip_partner_invite_log l where l.invited_by = v_me and l.sent_at > now() - interval '1 day') >= 20 then
    return query select 'busy'::text, v_person.id, v_person.username, v_person.display_name, v_person.avatar_path;
    return;
  end if;
  return query select 'ok'::text, v_person.id, v_person.username, v_person.display_name, v_person.avatar_path;
end;
$$;
revoke all on function public.preview_trip_partner(uuid, text) from public, anon;

-- Invites. Answers with the same status as the preview; 'ok' means the invite was sent.
create or replace function public.invite_trip_partner(p_trip uuid, p_username text)
returns table (status text, user_id uuid, username text, display_name text, avatar_path text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v record;
begin
  -- Two invites at once from one owner can't both slip under the limits.
  perform pg_advisory_xact_lock(hashtextextended('trip_partner_invite:' || coalesce(auth.uid()::text, ''), 0));
  select * into v from public.preview_trip_partner(p_trip, p_username) x;
  if v.status = 'ok' then
    insert into public.trip_partner_invites (trip_id, user_id, invited_by, status, created_at, decided_at)
    values (p_trip, v.user_id, auth.uid(), 'pending', now(), null)
    on conflict on constraint trip_partner_invites_pkey do update
      set invited_by = excluded.invited_by, status = 'pending', created_at = now(), decided_at = null;
    insert into public.trip_partner_invite_log (invited_by) values (auth.uid());
    delete from public.trip_partner_invite_log l where l.invited_by = auth.uid() and l.sent_at < now() - interval '2 days';
  end if;
  return query select v.status, v.user_id, v.username, v.display_name, v.avatar_path;
end;
$$;
revoke all on function public.invite_trip_partner(uuid, text) from public, anon;

-- The owner's list of waiting invites for one journey.
create or replace function public.trip_partner_invites_for(p_trip uuid)
returns table (user_id uuid, username text, display_name text, avatar_path text, invited_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_path, i.created_at
  from public.trip_partner_invites i
  join public.profiles p on p.id = i.user_id
  join public.trips t on t.id = i.trip_id
  where i.trip_id = p_trip and t.user_id = auth.uid()
    and i.status = 'pending' and i.created_at > now() - interval '14 days'
  order by i.created_at
$$;
revoke all on function public.trip_partner_invites_for(uuid) from public, anon;

create or replace function public.cancel_trip_partner_invite(p_trip uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.trips t where t.id = p_trip and t.user_id = auth.uid()) then
    raise exception 'Only the trip''s owner can do that' using errcode = '42501';
  end if;
  delete from public.trip_partner_invites i where i.trip_id = p_trip and i.user_id = p_user and i.status = 'pending';
end;
$$;
revoke all on function public.cancel_trip_partner_invite(uuid, uuid) from public, anon;

-- Invites waiting for me, newest first, with what the card shows.
create or replace function public.my_partner_invites()
returns table (trip_id uuid, title text, destination text, starts_on date, ends_on date,
               owner_id uuid, owner_username text, owner_name text, owner_avatar_path text,
               invited_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.title, t.destination, t.starts_on, t.ends_on,
         p.id, p.username, p.display_name, p.avatar_path,
         i.created_at, i.created_at + interval '14 days'
  from public.trip_partner_invites i
  join public.trips t on t.id = i.trip_id
  join public.profiles p on p.id = t.user_id
  where i.user_id = auth.uid() and i.status = 'pending' and i.created_at > now() - interval '14 days'
    and not public.blocked_with_me(p.id)
  order by i.created_at desc
$$;
revoke all on function public.my_partner_invites() from public, anon;

-- Accept or decline. Declining quietly, and optionally not letting that owner invite me again.
-- Answers 'accepted', 'declined', 'gone' (no invite, or it ended) or 'full'.
create or replace function public.answer_trip_partner_invite(p_trip uuid, p_accept boolean, p_block boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_invite public.trip_partner_invites%rowtype;
  v_owner uuid;
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select * into v_invite from public.trip_partner_invites i
  where i.trip_id = p_trip and i.user_id = v_me
  for update;
  select t.user_id into v_owner from public.trips t where t.id = p_trip;
  if v_invite.trip_id is null or v_invite.status <> 'pending' or v_invite.created_at <= now() - interval '14 days'
     or v_owner is null or public.blocked_with_me(v_owner) then
    return 'gone';
  end if;
  if p_accept then
    if (select count(*) from public.trip_members m where m.trip_id = p_trip and m.role = 'partner') >= 10 then
      return 'full';
    end if;
    insert into public.trip_members (trip_id, user_id, role, added_by)
    values (p_trip, v_me, 'partner', v_invite.invited_by)
    on conflict (trip_id, user_id) do nothing;
    delete from public.trip_partner_invites i where i.trip_id = p_trip and i.user_id = v_me;
    return 'accepted';
  end if;
  update public.trip_partner_invites i set status = 'declined', decided_at = now()
  where i.trip_id = p_trip and i.user_id = v_me;
  if p_block then
    insert into public.partner_invite_blocks (user_id, blocked_id) values (v_me, v_owner)
    on conflict do nothing;
  end if;
  return 'declined';
end;
$$;
revoke all on function public.answer_trip_partner_invite(uuid, boolean, boolean) from public, anon;

-- ---------------------------------------------------------------------------
-- The partner's side: the journeys they're in, and leaving
-- ---------------------------------------------------------------------------
-- What a partner's app shows of a journey: never its notes, budget or currency.
create or replace function public.partner_trip_cards()
returns table (trip_id uuid, title text, trip_type text, destination text, starts_on date, ends_on date,
               status text, created_at timestamptz, updated_at timestamptz,
               owner_id uuid, owner_username text, owner_name text, can_add boolean)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.title, t.trip_type, t.destination, t.starts_on, t.ends_on, t.status, t.created_at, t.updated_at,
         p.id, p.username, p.display_name, public._partners_can_add(t.id)
  from public.trip_members m
  join public.trips t on t.id = m.trip_id
  join public.profiles p on p.id = t.user_id
  where m.user_id = auth.uid() and m.role = 'partner'
$$;
revoke all on function public.partner_trip_cards() from public, anon;

-- A partner leaves. Their moments stay in the journey unless they ask to delete them; then the answer is
-- the photo files to remove from their own storage folder.
create or replace function public.leave_trip_partner(p_trip uuid, p_delete_moments boolean default false)
returns table (storage_path text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if not exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = v_me and m.role = 'partner') then
    raise exception 'You''re not a Trip Partner here' using errcode = '42501';
  end if;
  if p_delete_moments then
    return query
      select m.storage_path from public.entry_media m
      where m.trip_id = p_trip and m.user_id = v_me and m.storage_path is not null;
    delete from public.entry_media m where m.trip_id = p_trip and m.user_id = v_me;
    delete from public.entries e where e.trip_id = p_trip and e.user_id = v_me;
  end if;
  delete from public.trip_members m where m.trip_id = p_trip and m.user_id = v_me;
end;
$$;
revoke all on function public.leave_trip_partner(uuid, boolean) from public, anon;

-- ---------------------------------------------------------------------------
-- The owner's controls
-- ---------------------------------------------------------------------------
-- Remove a partner. Their moments stay in the journey, or move to their own journal.
create or replace function public.remove_trip_partner(p_trip uuid, p_user uuid, p_keep_moments boolean default true)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_moved int := 0;
begin
  if not exists (select 1 from public.trips t where t.id = p_trip and t.user_id = auth.uid()) then
    raise exception 'Only the trip''s owner can do that' using errcode = '42501';
  end if;
  if not exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = p_user and m.role = 'partner') then
    raise exception 'That person isn''t a Trip Partner here' using errcode = 'P0002';
  end if;
  if not p_keep_moments then
    v_moved := public._move_to_partner_journal(p_trip, p_user);
  end if;
  delete from public.trip_members m where m.trip_id = p_trip and m.user_id = p_user;
  return v_moved;
end;
$$;
revoke all on function public.remove_trip_partner(uuid, uuid, boolean) from public, anon;

-- Take one partner's moment out of the journey. It moves to their own journal; the owner can't edit it.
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
  if not exists (select 1 from public.trip_members m where m.trip_id = v_entry.trip_id and m.user_id = v_entry.user_id and m.role = 'partner') then
    raise exception 'Only a Trip Partner''s moment can be taken out' using errcode = '22023';
  end if;
  perform public._move_to_partner_journal(v_entry.trip_id, v_entry.user_id, p_entry);
end;
$$;
revoke all on function public.take_out_partner_moment(uuid) from public, anon;

-- Pause adding for every partner without removing anyone.
create or replace function public.set_trip_partners_paused(p_trip uuid, p_paused boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.trips t set partners_paused = coalesce(p_paused, false)
  where t.id = p_trip and t.user_id = auth.uid();
  if not found then
    raise exception 'Only the trip''s owner can do that' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.set_trip_partners_paused(uuid, boolean) from public, anon;

-- ---------------------------------------------------------------------------
-- Off until it launches (like crew in security round 2). tests/partners_on.sql switches it on.
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('preview_trip_partner', 'invite_trip_partner', 'trip_partner_invites_for',
                        'cancel_trip_partner_invite', 'my_partner_invites', 'answer_trip_partner_invite',
                        'partner_trip_cards', 'leave_trip_partner', 'remove_trip_partner',
                        'take_out_partner_moment', 'set_trip_partners_paused')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
