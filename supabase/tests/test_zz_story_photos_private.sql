\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = warning;
reset role;
-- Visitors who aren't signed in can't list or read any journal photo, not even a shared story's
-- (those come from the story-photos function). Asked as a visitor: a rule "to public" counts too.
insert into auth.users (email, raw_user_meta_data) values ('pia@photo.test', '{"display_name":"Pia","username":"pia_p"}');
insert into tests.users select email, id from auth.users where email = 'pia@photo.test';
select tests.act_as('pia@photo.test');
select tests.remember('ptrip', gen_random_uuid());
select tests.remember('pentry', gen_random_uuid());
insert into public.trips (id, user_id, title, visibility, share_id) values (tests.id('ptrip'), auth.uid(), 'Shared', 'link', 'photo-link-0001');
insert into public.entries (id, trip_id, user_id, recorded_at, body) values (tests.id('pentry'), tests.id('ptrip'), auth.uid(), now(), 'x');
insert into storage.objects (bucket_id, name) values ('entry-media', auth.uid() || '/' || tests.id('ptrip') || '/p.jpg');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('ptrip'), tests.id('pentry'), auth.uid(), auth.uid() || '/' || tests.id('ptrip') || '/p.jpg', 'image/jpeg');
select tests.check((select count(*) from storage.objects where bucket_id = 'entry-media' and name like '%/p.jpg') = 1, 'the owner sees the photo');
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
set role anon;
select tests.check(public.get_trip_story('photo-link-0001') is not null, 'the story is public');
select tests.check((select count(*) from storage.objects where bucket_id = 'entry-media') = 0, 'a visitor cannot list or read journal photos');
reset role;
\o
