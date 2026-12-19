-- Trip covers (one photo or a collage) on the story page, and the public link cards.
\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
reset role;

insert into auth.users (email, raw_user_meta_data) values
  ('cara@cover.test', '{"display_name":"Cara Thomas","username":"cara_c"}'),
  ('dev@cover.test', '{"display_name":"Dev","username":"dev_c"}');
insert into tests.users select email, id from auth.users where email like '%@cover.test';

select tests.act_as('cara@cover.test');
select tests.remember('ctrip', gen_random_uuid());
select tests.remember('cday1', gen_random_uuid());
select tests.remember('cday2', gen_random_uuid());
select tests.remember('p1', gen_random_uuid());
select tests.remember('p2', gen_random_uuid());
select tests.remember('p3', gen_random_uuid());
insert into public.trips (id, user_id, title, destination, starts_on, ends_on) values (tests.id('ctrip'), auth.uid(), 'Canada', 'Toronto', '2026-12-05', '2026-12-06');
insert into public.entries (id, trip_id, user_id, recorded_at, body) values
  (tests.id('cday1'), tests.id('ctrip'), auth.uid(), '2026-12-05T08:00:00Z', 'Day one'),
  (tests.id('cday2'), tests.id('ctrip'), auth.uid(), '2026-12-06T08:00:00Z', 'Day two');
insert into public.entry_media (id, trip_id, entry_id, user_id, storage_path, mime_type, created_at) values
  (tests.id('p1'), tests.id('ctrip'), tests.id('cday1'), auth.uid(), auth.uid() || '/' || tests.id('ctrip') || '/p1.jpg', 'image/jpeg', '2026-12-05T08:00:00Z'),
  (tests.id('p2'), tests.id('ctrip'), tests.id('cday1'), auth.uid(), auth.uid() || '/' || tests.id('ctrip') || '/p2.jpg', 'image/jpeg', '2026-12-05T08:01:00Z'),
  (tests.id('p3'), tests.id('ctrip'), tests.id('cday2'), auth.uid(), auth.uid() || '/' || tests.id('ctrip') || '/p3.jpg', 'image/jpeg', '2026-12-06T08:00:00Z'),
  (gen_random_uuid(), tests.id('ctrip'), tests.id('cday2'), auth.uid(), auth.uid() || '/' || tests.id('ctrip') || '/v.m4a', 'audio/mp4', '2026-12-06T08:01:00Z');

-- Only a well-formed cover is kept.
select tests.expect_error(format($$update public.trips set cover_layout = '{"style":"poster"}' where id = %L$$, tests.id('ctrip')), 'trips_cover_layout_shape');
select tests.expect_error(format($$update public.trips set cover_layout = '{"style":"collage","media":["1","2","3","4","5","6"]}' where id = %L$$, tests.id('ctrip')), 'trips_cover_layout_shape');

-- Only the owner can put a card in place, and only while the link is on.
select tests.expect_error($$insert into storage.objects (bucket_id, name) values ('story-cards', 'cover-link-0001.jpg')$$);
reset role;
update public.trips set share_id = 'cover-link-0001', visibility = 'link' where id = tests.id('ctrip');
select tests.act_as('dev@cover.test');
select tests.expect_error($$insert into storage.objects (bucket_id, name) values ('story-cards', 'cover-link-0001.jpg')$$);
select tests.expect_error($$insert into storage.objects (bucket_id, name) values ('story-cards', 'anything-else-01.jpg')$$);
select tests.act_as('cara@cover.test');
select tests.expect_error($$insert into storage.objects (bucket_id, name) values ('story-cards', 'some-other-name.jpg')$$);
insert into storage.objects (bucket_id, name) values ('story-cards', 'cover-link-0001.jpg');
reset role;

-- Never chosen: a collage, first photo of each day first.
set role anon;
create temp table cover_story (j json);
grant all on cover_story to anon, authenticated;
insert into cover_story select public.get_trip_story('cover-link-0001');
select tests.check((select j -> 'cover' ->> 'style' from cover_story) = 'collage', 'auto cover is a collage');
select tests.check((select j -> 'cover' -> 'photos' ->> 1 from cover_story) like '%/p3.jpg', 'first photo of day two comes second');
select tests.check((select json_array_length(j -> 'cover' -> 'photos') from cover_story) = 3, 'voice notes are never on the cover');
-- What chats show: name, who, counts, and the card.
select tests.check((select public.get_story_meta('cover-link-0001') ->> 'author') = 'Cara', 'preview shows the first name');
select tests.check((select (public.get_story_meta('cover-link-0001') ->> 'photos')::int) = 3, 'preview counts photos');
select tests.check((select public.get_story_meta('cover-link-0001') ->> 'card') like 'cover-link-0001.jpg?v=%', 'preview points at the card');
select tests.check(public.get_story_meta('not-a-real-link') is null, 'unknown link: nothing');
select tests.expect_error(format($$select public.story_cover(%L, null)$$, tests.id('ctrip')), 'permission denied');
reset role;

-- One photo, chosen.
select tests.act_as('cara@cover.test');
update public.trips set cover_layout = jsonb_build_object('style', 'photo', 'media', jsonb_build_array(tests.id('p2')::text)) where id = tests.id('ctrip');
reset role;
set role anon;
truncate cover_story;
insert into cover_story select public.get_trip_story('cover-link-0001');
select tests.check((select j -> 'cover' ->> 'style' from cover_story) = 'photo', 'one photo');
select tests.check((select j -> 'cover' -> 'photos' ->> 0 from cover_story) like '%/p2.jpg', 'the chosen photo');
reset role;

-- A collage in the order picked.
select tests.act_as('cara@cover.test');
update public.trips set cover_layout = jsonb_build_object('style', 'collage', 'media', jsonb_build_array(tests.id('p3')::text, tests.id('p1')::text)) where id = tests.id('ctrip');
reset role;
set role anon;
truncate cover_story;
insert into cover_story select public.get_trip_story('cover-link-0001');
select tests.check((select j -> 'cover' -> 'photos' ->> 0 from cover_story) like '%/p3.jpg' and (select json_array_length(j -> 'cover' -> 'photos') from cover_story) = 2, 'collage in the order picked');
reset role;

-- Link off: no preview, and the owner can still remove the card.
update public.trips set visibility = 'private' where id = tests.id('ctrip');
set role anon;
select tests.check(public.get_story_meta('cover-link-0001') is null, 'link off: no preview');
reset role;
select tests.act_as('dev@cover.test');
delete from storage.objects where bucket_id = 'story-cards' and name = 'cover-link-0001.jpg';
reset role;
select tests.check((select count(*) from storage.objects where bucket_id = 'story-cards') = 1, 'a stranger cannot remove the card');
select tests.act_as('cara@cover.test');
delete from storage.objects where bucket_id = 'story-cards' and name = 'cover-link-0001.jpg';
reset role;
select tests.check((select count(*) from storage.objects where bucket_id = 'story-cards') = 0, 'the owner removes the card');
