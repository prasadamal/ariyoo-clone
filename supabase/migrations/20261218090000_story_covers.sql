-- Trip covers: one photo or a collage of up to 5 of the journey's photos, chosen in the app.
-- The same choice is the cover inside the app, the top of the story page and the wide link card
-- that WhatsApp and other chats show for a trip link.
--
-- cover_layout: {"style": "auto" | "photo" | "collage", "media": [entry_media ids, at most 5]}.
-- Null or "auto": a collage when the journey has 2 or more photos, else its first photo.

alter table public.trips add column if not exists cover_layout jsonb;

alter table public.trips drop constraint if exists trips_cover_layout_shape;
alter table public.trips add constraint trips_cover_layout_shape check (
  cover_layout is null or (
    jsonb_typeof(cover_layout) = 'object'
    and coalesce(cover_layout->>'style', 'auto') in ('auto', 'photo', 'collage')
    and (
      cover_layout->'media' is null
      or (jsonb_typeof(cover_layout->'media') = 'array' and jsonb_array_length(cover_layout->'media') <= 5)
    )
    and pg_column_size(cover_layout) < 1024
  )
);

-- The cover of one journey, as storage paths (entry-media bucket), for the story page and the
-- link-preview program. Only called from the security definer functions below, never by clients.
create or replace function public.story_cover(p_trip_id uuid, p_layout jsonb)
returns json
language sql
stable
security definer
set search_path to 'public'
as $function$
  with photos as (
    -- The journey's photos (no voice notes or videos).
    select m.id, m.storage_path, e.recorded_at, m.created_at
    from public.entry_media m
    join public.entries e on e.id = m.entry_id
    where e.trip_id = p_trip_id
      and m.storage_path is not null
      and coalesce(m.mime_type, '') not like 'audio%'
      and coalesce(m.mime_type, '') not like 'video%'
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

-- The story page's data, now with the journey's cover.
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

-- What a chat app's link preview needs, without the moments themselves: title, who, when, how
-- much, and whether the app has made the wide link card. Null when the link is off.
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
      where e.trip_id = t.id and m.storage_path is not null and coalesce(m.mime_type, '') like 'image%'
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

revoke all on function public.get_story_meta(text) from public;
grant execute on function public.get_story_meta(text) to anon, authenticated;

-- The wide link cards (1200 x 630 JPEG, "<share_id>.jpg"). Public, because chat apps fetch the
-- picture without signing in; the name is the link's own random id, and the app deletes the card
-- when the link is turned off. Only the journey's owner can add, replace or remove its card, and
-- only while the link is on (removing works any time).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-cards', 'story-cards', true, 1048576, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

drop policy if exists "story cards: owner adds" on storage.objects;
create policy "story cards: owner adds" on storage.objects for insert to authenticated
with check (
  bucket_id = 'story-cards'
  and exists (
    select 1 from public.trips t
    where t.user_id = (select auth.uid())
      and t.visibility = 'link'
      and t.share_id is not null
      and storage.objects.name = t.share_id || '.jpg'
  )
);

drop policy if exists "story cards: owner replaces" on storage.objects;
create policy "story cards: owner replaces" on storage.objects for update to authenticated
using (
  bucket_id = 'story-cards'
  and exists (select 1 from public.trips t where t.user_id = (select auth.uid()) and storage.objects.name = t.share_id || '.jpg')
)
with check (
  bucket_id = 'story-cards'
  and exists (
    select 1 from public.trips t
    where t.user_id = (select auth.uid()) and t.visibility = 'link' and storage.objects.name = t.share_id || '.jpg'
  )
);

drop policy if exists "story cards: owner reads" on storage.objects;
create policy "story cards: owner reads" on storage.objects for select to authenticated
using (
  bucket_id = 'story-cards'
  and exists (select 1 from public.trips t where t.user_id = (select auth.uid()) and storage.objects.name = t.share_id || '.jpg')
);

drop policy if exists "story cards: owner removes" on storage.objects;
create policy "story cards: owner removes" on storage.objects for delete to authenticated
using (
  bucket_id = 'story-cards'
  and exists (select 1 from public.trips t where t.user_id = (select auth.uid()) and storage.objects.name = t.share_id || '.jpg')
);
