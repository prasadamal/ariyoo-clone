-- Wayfare's side of the one admin app for both apps (apps/corporate-web/control).
--
-- What an admin may see is what the privacy page says: the account, numbers, what was reported, and what people write to us.
-- Never a journey, a moment, a photo or a place of somebody's: those are "only you" there, and nothing here returns them.
--
--   1. admin_log: everything an admin does, and each look at a person
--   2. People: find, look at one, correct the profile, take the picture away, stop shared links, sign out, remove
--   3. Reports with the person and the words they are about
--   4. The actions there were already, now written down too
--
-- Every function checks _require_admin() first. Re-runnable.

-- ---------------------------------------------------------------------------
-- 1. The log
-- ---------------------------------------------------------------------------
create table if not exists public.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_id uuid references auth.users (id) on delete set null,
  action text not null,
  target text,
  -- Which fields, how many, why. Never what somebody wrote or is called.
  details jsonb not null default '{}'::jsonb
);
alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated;

create or replace function public._admin_note(p_action text, p_target text default null, p_details jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.admin_log (admin_id, action, target, details) values (auth.uid(), p_action, p_target, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function public._admin_note(text, text, jsonb) from public, anon, authenticated;

create or replace function public.admin_log_list(p_before bigint default null)
returns table (id bigint, at timestamptz, action text, target text, details jsonb)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  return query select l.id, l.at, l.action, l.target, l.details from public.admin_log l
    where p_before is null or l.id < p_before order by l.id desc limit 30;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. People
-- ---------------------------------------------------------------------------
-- p_filter: all, new, active, suspended.
create or replace function public.admin_people(p_search text default '', p_filter text default 'all', p_limit int default 30, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q text := lower(btrim(coalesce(p_search, '')));
  v jsonb;
begin
  perform public._require_admin();
  -- "@maya" is how the app writes a username.
  q := ltrim(q, '@');
  with hits as (
    select p.id, p.username, p.display_name, u.email::text as email, p.avatar_path, p.created_at, p.last_active_at, u.last_sign_in_at,
      coalesce(u.banned_until > now(), false) as suspended,
      exists (select 1 from public.admin_users a where a.user_id = p.id) as is_admin,
      case when q = '' then 0 when p.username = q or lower(u.email) = q or lower(p.display_name) = q then 0
           when position(q in coalesce(p.username, '')) = 1 or position(q in lower(coalesce(p.display_name, ''))) = 1 then 1 else 2 end as rank
    from public.profiles p join auth.users u on u.id = p.id
    where (q = '' or position(q in coalesce(p.username, '')) > 0 or position(q in lower(coalesce(p.display_name, ''))) > 0
           or position(q in lower(coalesce(u.email, ''))) > 0 or p.id::text = q)
      and case p_filter
        when 'new' then p.created_at > now() - interval '7 days'
        when 'active' then p.last_active_at > now() - interval '7 days'
        when 'suspended' then u.banned_until > now()
        else true end
  ), page as (
    select * from hits order by rank, created_at desc, id limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object('total', (select count(*) from hits), 'people', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'username', g.username, 'name', g.display_name, 'email', g.email, 'avatar', g.avatar_path, 'joined', g.created_at,
      'last_active', greatest(g.last_active_at, g.last_sign_in_at), 'suspended', g.suspended, 'is_admin', g.is_admin,
      'journeys', (select count(*) from public.trips t where t.user_id = g.id and t.trip_type <> 'everyday')
    ) order by g.rank, g.created_at desc, g.id) from page g), '[]'::jsonb)) into v;
  return v;
end;
$$;

-- Who a reported thing is from, and what it says. Only ever called for something in a report.
create or replace function public._reported_thing(p_type text, p_id uuid)
returns table (person uuid, words text, hidden boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.bio, null::boolean from public.profiles p where p_type = 'profile' and p.id = p_id
  union all select x.user_id, x.body, x.hidden from public.posts x where p_type = 'post' and x.id = p_id
  union all select x.user_id, x.body, x.hidden from public.post_comments x where p_type = 'comment' and x.id = p_id
  union all select x.sender_id, x.body, x.hidden from public.messages x where p_type = 'message' and x.id = p_id
  union all select x.user_id, concat_ws(E'\n', x.title, x.body), x.hidden from public.board_posts x where p_type = 'board_post' and x.id = p_id
  union all select x.user_id, x.body, x.hidden from public.place_tips x where p_type = 'tip' and x.id = p_id
$$;
revoke all on function public._reported_thing(text, uuid) from public, anon, authenticated;

create or replace function public.admin_reports_full(p_status text default 'open')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform public._require_admin();
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'at', r.created_at, 'reason', r.reason, 'details', r.details, 'status', r.status, 'type', r.target_type, 'target', r.target_id,
      'words', w.words, 'hidden', w.hidden,
      'reporter', case when rp.id is null then null else jsonb_build_object('id', rp.id, 'username', rp.username, 'name', rp.display_name) end,
      'reported', case when dp.id is null then null else jsonb_build_object('id', dp.id, 'username', dp.username, 'name', dp.display_name, 'avatar', dp.avatar_path,
        'suspended', coalesce(du.banned_until > now(), false),
        'reports', (select count(*) from public.reports o where o.target_id = dp.id and o.target_type = 'profile')) end
    ) order by r.status = 'open' desc, r.created_at desc), '[]'::jsonb) into v
  from (select * from public.reports x where p_status is null or p_status = 'all' or x.status = p_status order by x.created_at desc limit 100) r
  left join public.profiles rp on rp.id = r.reporter_id
  left join lateral public._reported_thing(r.target_type, r.target_id) w on true
  left join public.profiles dp on dp.id = w.person
  left join auth.users du on du.id = dp.id;
  return v;
end;
$$;

-- Hides (or shows again) the post, comment, message, tip or board entry a report is about.
create or replace function public.admin_hide_reported(p_report uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reports;
  tables constant jsonb := '{"post": "posts", "comment": "post_comments", "message": "messages", "board_post": "board_posts", "tip": "place_tips"}';
  n int;
begin
  perform public._require_admin();
  select * into r from public.reports where id = p_report;
  if r.id is null or not (tables ? r.target_type) then
    raise exception 'Nothing to hide here' using errcode = 'P0002';
  end if;
  execute format('update public.%I set hidden = $1 where id = $2', tables ->> r.target_type) using coalesce(p_hidden, true), r.target_id;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'It is gone already' using errcode = 'P0002';
  end if;
  perform public._admin_note(case when coalesce(p_hidden, true) then 'reported_hide' else 'reported_show' end, r.target_id::text, jsonb_build_object('type', r.target_type));
end;
$$;

create or replace function public._admin_person(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'username', p.username, 'name', p.display_name, 'bio', p.bio, 'avatar', p.avatar_path, 'country', p.home_country,
    'email', u.email, 'email_confirmed', u.email_confirmed_at is not null,
    'signs_in_with', coalesce((select jsonb_agg(distinct i.provider) from auth.identities i where i.user_id = p.id), '[]'::jsonb),
    'joined', p.created_at, 'last_active', greatest(p.last_active_at, u.last_sign_in_at),
    'suspended', coalesce(u.banned_until > now(), false),
    'is_admin', exists (select 1 from public.admin_users a where a.user_id = p.id),
    'numbers', jsonb_build_object(
      'journeys', (select count(*) from public.trips t where t.user_id = p.id and t.trip_type <> 'everyday'),
      'moments', (select count(*) from public.entries e where e.user_id = p.id),
      'photos', (select count(*) from public.entry_media m where m.user_id = p.id and coalesce(m.mime_type, '') not like 'audio%'),
      'voice', (select count(*) from public.entry_media m where m.user_id = p.id and coalesce(m.mime_type, '') like 'audio%'),
      'joined_journeys', (select count(*) from public.trip_members m where m.user_id = p.id),
      'shared_links', (select count(*) from public.trips t where t.user_id = p.id and t.visibility = 'link' and t.share_id is not null),
      'devices', (select count(*) from public.push_tokens k where k.user_id = p.id),
      'sessions', (select count(*) from auth.sessions s where s.user_id = p.id),
      'blocked_by', (select count(*) from public.blocks b where b.blocked_id = p.id),
      'reported_by_them', (select count(*) from public.reports r where r.reporter_id = p.id)),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'reason', r.reason, 'details', r.details, 'status', r.status, 'type', r.target_type) order by r.created_at desc)
      from public.reports r cross join lateral public._reported_thing(r.target_type, r.target_id) w where w.person = p.id), '[]'::jsonb),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'at', f.created_at, 'message', f.message, 'handled', f.handled_at is not null) order by f.created_at desc)
      from (select * from public.app_feedback x where x.user_id = p.id order by x.created_at desc limit 20) f), '[]'::jsonb))
  from public.profiles p join auth.users u on u.id = p.id
  where p.id = p_user
$$;
revoke all on function public._admin_person(uuid) from public, anon, authenticated;

create or replace function public.admin_person(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform public._require_admin();
  v := public._admin_person(p_user);
  if v is null then
    raise exception 'No such user' using errcode = 'P0002';
  end if;
  perform public._admin_note('person_view', p_user::text);
  return v;
end;
$$;

-- Null leaves a field as it is, '' empties it (not the username).
create or replace function public.admin_person_edit(p_user uuid, p_username text default null, p_name text default null, p_bio text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text := lower(btrim(p_username));
  was public.profiles;
  changed text[];
begin
  perform public._require_admin();
  select * into was from public.profiles where id = p_user for update;
  if was.id is null then
    raise exception 'No such user' using errcode = 'P0002';
  end if;
  if v_username is not null and v_username !~ '^[a-z0-9_.]{3,24}$' then
    raise exception 'A username has 3 to 24 small letters, numbers, dots or _' using errcode = '22023';
  end if;
  if char_length(btrim(p_name)) > 60 or char_length(btrim(p_bio)) > 280 then
    raise exception 'That is too long: a name has up to 60 letters, a bio up to 280' using errcode = '22023';
  end if;
  changed := array_remove(array[
    case when v_username is distinct from was.username and v_username is not null then 'username' end,
    case when p_name is not null and nullif(btrim(p_name), '') is distinct from was.display_name then 'name' end,
    case when p_bio is not null and nullif(btrim(p_bio), '') is distinct from was.bio then 'bio' end], null);
  if cardinality(changed) > 0 then
    update public.profiles set
      username = coalesce(v_username, username),
      display_name = case when p_name is null then display_name else nullif(btrim(p_name), '') end,
      bio = case when p_bio is null then bio else nullif(btrim(p_bio), '') end,
      updated_at = now()
    where id = p_user;
    perform public._admin_note('person_edit', p_user::text, jsonb_build_object('fields', to_jsonb(changed)));
  end if;
  return public._admin_person(p_user);
exception when unique_violation then
  raise exception 'Somebody has this username already' using errcode = '23505';
end;
$$;

-- Takes the profile picture off. The file goes first, by the admin app, through storage (the rules below).
create or replace function public.admin_person_picture_off(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  update public.profiles set avatar_path = null, updated_at = now() where id = p_user;
  if not found then
    raise exception 'No such user' using errcode = 'P0002';
  end if;
  perform public._admin_note('person_picture_off', p_user::text);
  return public._admin_person(p_user);
end;
$$;

-- Profile pictures are public anyway; storage needs both rules for a delete. Not for any other bucket of people's own.
drop policy if exists "avatars: moderator reads" on storage.objects;
create policy "avatars: moderator reads" on storage.objects for select to authenticated
using (bucket_id = 'avatars' and (select public.is_admin()));
drop policy if exists "avatars: moderator removes" on storage.objects;
create policy "avatars: moderator removes" on storage.objects for delete to authenticated
using (bucket_id = 'avatars' and (select public.is_admin()));

-- Every public link of this person's stops opening. The ids come back so that the links' pictures can go too.
create or replace function public.admin_person_stop_links(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ids text[];
begin
  perform public._require_admin();
  with stopped as (
    update public.trips set visibility = 'private', updated_at = now()
    where user_id = p_user and visibility = 'link' and share_id is not null
    returning share_id
  )
  select coalesce(array_agg(share_id), '{}') into ids from stopped;
  perform public._admin_note('person_links_stop', p_user::text, jsonb_build_object('links', cardinality(ids)));
  return jsonb_build_object('person', public._admin_person(p_user), 'share_ids', to_jsonb(ids));
end;
$$;

-- Signed out everywhere. A phone that is open keeps its pass until it runs out, at most an hour; then it has to sign in.
create or replace function public._sign_out(p_user uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from auth.sessions where user_id = p_user;
  delete from public.push_tokens where user_id = p_user;
$$;
revoke all on function public._sign_out(uuid) from public, anon, authenticated;

create or replace function public.admin_person_sign_out(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'No such user' using errcode = 'P0002';
  end if;
  perform public._sign_out(p_user);
  perform public._admin_note('person_sign_out', p_user::text);
  return public._admin_person(p_user);
end;
$$;

-- The rules for removing an account; the edge function "remove-account" calls this as the admin, and removes the files and
-- the account only when it answers. p_typed: the person's username, typed by hand. From here on they can't sign in or upload.
create or replace function public.admin_person_remove_start(p_user uuid, p_typed text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
begin
  perform public._require_admin();
  select coalesce(p.username, p.display_name, p.id::text) into v_username from public.profiles p where p.id = p_user;
  if v_username is null then
    raise exception 'No such user' using errcode = 'P0002';
  end if;
  if p_user = auth.uid() or exists (select 1 from public.admin_users a where a.user_id = p_user) then
    raise exception 'An admin can''t be removed here' using errcode = '42501';
  end if;
  if ltrim(lower(btrim(coalesce(p_typed, ''))), '@') <> lower(v_username) then
    raise exception 'What you typed isn''t this person''s username' using errcode = '22023';
  end if;
  update auth.users set banned_until = now() + interval '100 years' where id = p_user;
  perform public._sign_out(p_user);
  perform public._admin_note('person_remove', p_user::text, jsonb_build_object('reason', left(btrim(coalesce(p_reason, '')), 300)));
  return jsonb_build_object('share_ids', coalesce((select jsonb_agg(t.share_id) from public.trips t where t.user_id = p_user and t.share_id is not null), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The actions there were, as they were (20261124150000, 20261226170000), and written down
-- ---------------------------------------------------------------------------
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
  perform public._admin_note(case when p_suspended then 'person_suspend' else 'person_restore' end, p_user::text);
end;
$$;

create or replace function public.admin_disable_story(p_share_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_trip uuid;
begin
  perform public._require_admin();
  update public.trips
     set visibility = 'private', updated_at = now()
   where share_id = p_share_id and visibility = 'link'
  returning title, id into v_title, v_trip;
  if v_title is null then
    raise exception 'No story with that link' using errcode = 'P0002';
  end if;
  perform public._admin_note('link_stop', v_trip::text);
  return v_title;
end;
$$;

create or replace function public.admin_feedback_mark(p_id bigint, p_handled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  update public.app_feedback set handled_at = case when p_handled then now() else null end where id = p_id;
  perform public._admin_note(case when p_handled then 'feedback_done' else 'feedback_open' end, p_id::text);
end;
$$;

create or replace function public.admin_report_set(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  if p_status not in ('open', 'reviewed', 'actioned', 'dismissed') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  update public.reports set status = p_status where id = p_id;
  perform public._admin_note('report_set', p_id::text, jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.admin_announce(p_message text, p_tone text default 'info', p_days int default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  perform public._require_admin();
  update public.app_announcements set ends_at = now() where ends_at is null or ends_at > now();
  insert into public.app_announcements (message, tone, ends_at, created_by)
  values (trim(p_message), coalesce(p_tone, 'info'), case when p_days is null then null else now() + make_interval(days => p_days) end, auth.uid())
  returning id into v_id;
  perform public._admin_note('banner', v_id::text, jsonb_build_object('days', p_days));
  return v_id;
end;
$$;

create or replace function public.admin_announce_clear()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  update public.app_announcements set ends_at = now() where ends_at is null or ends_at > now();
  perform public._admin_note('banner_clear');
end;
$$;

create or replace function public._note_push_announcement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._admin_note(case when new.audience = 'test' then 'push_test' else 'push_everyone' end, new.id::text, jsonb_build_object('people', new.people));
  return new;
end;
$$;
revoke all on function public._note_push_announcement() from public, anon, authenticated;
drop trigger if exists push_announcements_note on public.push_announcements;
create trigger push_announcements_note after insert on public.push_announcements
  for each row execute function public._note_push_announcement();

do $$
declare
  f text;
begin
  foreach f in array array[
    'admin_log_list(bigint)', 'admin_people(text, text, int, int)', 'admin_reports_full(text)', 'admin_hide_reported(uuid, boolean)', 'admin_person(uuid)',
    'admin_person_edit(uuid, text, text, text)', 'admin_person_picture_off(uuid)', 'admin_person_stop_links(uuid)', 'admin_person_sign_out(uuid)',
    'admin_person_remove_start(uuid, text, text)', 'admin_set_suspended(uuid, boolean)', 'admin_disable_story(text)', 'admin_feedback_mark(bigint, boolean)',
    'admin_report_set(uuid, text)', 'admin_announce(text, text, int)', 'admin_announce_clear()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
