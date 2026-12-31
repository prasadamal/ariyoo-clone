-- Notifications from the owner: one message, written in the admin console, to every phone and browser that switched on
-- "News from Wayfare" in Settings. Meant to be rare.
--
--   1. Browsers can sign up too (iPhones, for Wayfare on the Home Screen). Their address is longer than a phone's.
--   2. push_announcements: what was sent, with counts, never who got it.
--   3. admin_push_overview / admin_push_note: read and prepare a send. Sending itself is the edge function "announce",
--      which calls admin_push_note as the signed-in admin. So the rules stand here, not in the page:
--        - admins only,
--        - the same words must have reached the admin's own phone within a day,
--        - the number of people is still the one that was confirmed,
--        - the same words go to everyone once (a unique index, so two taps or two pages can't send twice).
--
-- Safe to re-run, and safe before the function or the app: nothing uses it until they are there.
set client_min_messages = warning;

-- ---------------------------------------------------------------------------
-- 1. Signing up: Expo's token from a phone, or "webpush:" and a browser's address and keys
-- ---------------------------------------------------------------------------
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_token is null or char_length(p_token) < 10 or char_length(p_token) > (case when p_token like 'webpush:%' then 2000 else 300 end) then
    raise exception 'invalid push token';
  end if;
  if p_token like 'webpush:%' and p_token !~ '^webpush:[A-Za-z0-9_-]+$' then
    raise exception 'invalid push token';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, auth.uid(), left(p_platform, 20), now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- A browser gets a new address each time its data is cleared; nobody uses more than ten devices at once.
  delete from public.push_tokens t
  where t.user_id = auth.uid()
    and t.token not in (select k.token from public.push_tokens k where k.user_id = auth.uid() order by k.updated_at desc, (k.token = p_token) desc limit 10);
end;
$$;
revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. What was sent
-- ---------------------------------------------------------------------------
create table if not exists public.push_announcements (
  id bigint generated always as identity primary key,
  audience text not null check (audience in ('test', 'everyone')),
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 180),
  content_key text not null,
  -- sending: noted, on its way. failed: it reached nobody, so the same words may go again.
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  people int not null default 0,
  devices int not null default 0,
  accepted int not null default 0,
  refused int not null default 0,
  errors jsonb not null default '{}'::jsonb,
  -- Expo's receipt numbers, to ask later whether Google or Apple took it, and their answer.
  tickets jsonb not null default '[]'::jsonb,
  receipts jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create unique index if not exists push_announcements_everyone_once on public.push_announcements (content_key)
  where audience = 'everyone' and status <> 'failed';
create index if not exists push_announcements_created_by_idx on public.push_announcements (created_by);
alter table public.push_announcements enable row level security;
revoke all on public.push_announcements from public, anon, authenticated;

-- The same words are the same message, whatever the spaces and capitals.
create or replace function public._push_words(p_title text, p_body text)
returns text
language sql
immutable
set search_path = public
as $$
  select md5(lower(regexp_replace(btrim(p_title), '\s+', ' ', 'g')) || E'\n' || lower(regexp_replace(btrim(p_body), '\s+', ' ', 'g')))
$$;
revoke all on function public._push_words(text, text) from public, anon, authenticated;

-- Whether a try-out counts. Without a Firebase key only browsers get a message, so everyone's phone would miss it.
create or replace function public._push_arrived(a public.push_announcements)
returns boolean
language sql
immutable
set search_path = public
as $$
  select a.accepted > coalesce((a.receipts ->> 'refused')::int, 0)
    and not (a.errors || coalesce(a.receipts -> 'errors', '{}'::jsonb)) ?| array['InvalidCredentials', 'MismatchSenderId']
$$;
revoke all on function public._push_arrived(public.push_announcements) from public, anon, authenticated;

-- Everyone who can be reached now: an account that isn't suspended, with News from Wayfare on somewhere.
create or replace function public._push_reachable()
returns table (user_id uuid, token text)
language sql
stable
security definer
set search_path = public
as $$
  select t.user_id, t.token
  from public.push_tokens t
  join auth.users u on u.id = t.user_id
  where u.banned_until is null or u.banned_until <= now()
$$;
revoke all on function public._push_reachable() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. For the admin console
-- ---------------------------------------------------------------------------
-- Who a message would reach now, and what was sent before. Never the push addresses themselves.
create or replace function public.admin_push_overview()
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
  with per as (
    select r.user_id, count(*) filter (where r.token not like 'webpush:%') as phones, count(*) filter (where r.token like 'webpush:%') as browsers
    from public._push_reachable() r group by r.user_id
  )
  select jsonb_build_object(
    'people', (select count(*) from per),
    'phones', coalesce((select sum(phones) from per), 0),
    'browsers', coalesce((select sum(browsers) from per), 0),
    'mine', coalesce((select phones + browsers from per where user_id = auth.uid()), 0),
    'list', coalesce((
      select jsonb_agg(jsonb_build_object('name', l.name, 'username', l.username, 'phones', l.phones, 'browsers', l.browsers) order by l.name)
      from (select coalesce(p.display_name, p.username, 'Traveller') as name, p.username, per.phones, per.browsers
            from per left join public.profiles p on p.id = per.user_id order by 1 limit 200) l), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(to_jsonb(h) order by h.created_at desc)
      from (select a.id, a.audience, a.title, a.body, a.status, a.people, a.devices, a.accepted, a.refused, a.errors, a.receipts, a.created_at,
                   public._push_arrived(a) as arrived,
                   jsonb_array_length(a.tickets) as tickets
            from public.push_announcements a order by a.created_at desc limit 20) h), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;

-- Checks the rules and notes the send. The edge function then sends what it finds under this number.
create or replace function public.admin_push_note(p_audience text, p_title text, p_body text, p_people int default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_key text;
  v_people int;
  v_devices int;
  v_id bigint;
begin
  perform public._require_admin();
  if char_length(v_title) not between 1 and 60 or char_length(v_body) not between 1 and 180 then
    raise exception 'Write a title (up to 60 letters) and a message (up to 180).' using errcode = '22023';
  end if;
  v_key := public._push_words(v_title, v_body);
  if p_audience = 'test' then
    select count(distinct r.user_id), count(*) into v_people, v_devices from public._push_reachable() r where r.user_id = auth.uid();
    if v_devices = 0 then
      raise exception 'Switch on News from Wayfare in the app''s Settings first, signed in with this account.' using errcode = 'P0001';
    end if;
  elsif p_audience = 'everyone' then
    if exists (select 1 from public.push_announcements a where a.audience = 'everyone' and a.status <> 'failed' and a.content_key = v_key) then
      raise exception 'These words went to everyone before. Change them to send again.' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.push_announcements a
      where a.audience = 'test' and a.content_key = v_key and a.created_at > now() - interval '1 day'
        and public._push_arrived(a)
    ) then
      raise exception 'Try exactly these words on your own phone first.' using errcode = 'P0001';
    end if;
    select count(distinct r.user_id), count(*) into v_people, v_devices from public._push_reachable() r;
    if v_people is distinct from p_people then
      raise exception 'It would reach % now, not %. Look again, then send.', v_people, coalesce(p_people, 0) using errcode = 'P0001';
    end if;
    if v_people = 0 then
      raise exception 'Nobody has News from Wayfare on yet.' using errcode = 'P0001';
    end if;
  else
    raise exception 'Unknown audience' using errcode = '22023';
  end if;
  insert into public.push_announcements (audience, title, body, content_key, people, devices, created_by)
  values (p_audience, v_title, v_body, v_key, v_people, v_devices, auth.uid())
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'These words went to everyone before. Change them to send again.' using errcode = 'P0001';
end;
$$;

-- The addresses for one noted send, handed out once: a second call for the same number gets nothing. Server only.
create or replace function public._push_start(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.push_announcements;
begin
  update public.push_announcements set started_at = now() where id = p_id and status = 'sending' and started_at is null returning * into v;
  if v.id is null then
    raise exception 'Already sent' using errcode = 'P0001';
  end if;
  return jsonb_build_object('title', v.title, 'body', v.body, 'tokens', coalesce((
    select jsonb_agg(r.token) from public._push_reachable() r where v.audience = 'everyone' or r.user_id = v.created_by), '[]'::jsonb));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['admin_push_overview()', 'admin_push_note(text, text, text, int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public._push_start(bigint) from public, anon, authenticated;
  grant execute on function public._push_start(bigint) to service_role;
end $$;
