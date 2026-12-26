-- Security round 2: what the audit of 26 Dec 2026 could do, tried again. Each must fail.
-- Cast: Vera shares a trip story, Rex is a stranger with an account and her link, Mo moderates.
\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
reset role;

-- Crew was switched back on for its own tests: apply the lockdown again first.
\ir ../migrations/20261226170000_security_round2.sql
\o /dev/null

insert into auth.users (email, raw_user_meta_data) values
  ('vera@round2.test', '{"display_name":"Vera Nair","username":"vera_r"}'),
  ('rex@round2.test', '{"display_name":"Rex","username":"rex_r"}'),
  ('mo@round2.test', '{"display_name":"Mo","username":"mo_r"}');
insert into tests.users select email, id from auth.users where email like '%@round2.test';
insert into public.admin_users (user_id) values (tests.uid('mo@round2.test'));

-- Vera's shared journey, with one photo and one voice note.
select tests.act_as('vera@round2.test');
select tests.remember('r2trip', gen_random_uuid());
select tests.remember('r2entry', gen_random_uuid());
select tests.remember('r2photo', gen_random_uuid());
insert into public.trips (id, user_id, title, visibility, share_id) values (tests.id('r2trip'), auth.uid(), 'Vera in Goa', 'link', 'round2-link-01');
insert into public.entries (id, trip_id, user_id, recorded_at, body) values (tests.id('r2entry'), tests.id('r2trip'), auth.uid(), now(), 'Beach day');
insert into public.entry_media (id, trip_id, entry_id, user_id, storage_path, mime_type) values
  (tests.id('r2photo'), tests.id('r2trip'), tests.id('r2entry'), auth.uid(), auth.uid() || '/' || tests.id('r2trip') || '/mine.jpg', 'image/jpeg'),
  (gen_random_uuid(), tests.id('r2trip'), tests.id('r2entry'), auth.uid(), auth.uid() || '/' || tests.id('r2trip') || '/voice.m4a', 'audio/m4a');

-- 1. Rex reads the moment's id from the public story and adds his own photo to it.
select tests.act_as('rex@round2.test');
select tests.remember('rextrip', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('rextrip'), auth.uid(), 'Mine');
select tests.check((select public.get_trip_story('round2-link-01') -> 'moments' -> 0 ->> 'id') = tests.id('r2entry')::text, 'the story page data names the moment');
select tests.expect_error(format(
  $$insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type) values (%L, %L, %L, %L, 'image/jpeg')$$,
  tests.id('rextrip'), tests.id('r2entry'), auth.uid(), auth.uid() || '/x/evil.jpg'), 'someone else');
-- Nor by adding it to a moment of his own and pointing it at hers afterwards.
select tests.remember('rexentry', gen_random_uuid());
insert into public.entries (id, trip_id, user_id, recorded_at, body) values (tests.id('rexentry'), tests.id('rextrip'), auth.uid(), now(), 'x');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('rextrip'), tests.id('rexentry'), auth.uid(), auth.uid() || '/x/evil.jpg', 'image/jpeg');
select tests.expect_error(format($$update public.entry_media set entry_id = %L where user_id = auth.uid()$$, tests.id('r2entry')), 'someone else');
reset role;

-- A row like that from before this rule stays out of the story, its cover and its count too.
alter table public.entry_media disable trigger entry_media_with_its_moment;
update public.entry_media set entry_id = tests.id('r2entry') where user_id = tests.uid('rex@round2.test');
alter table public.entry_media enable trigger entry_media_with_its_moment;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select tests.check((select json_array_length(public.get_trip_story('round2-link-01') -> 'moments' -> 0 -> 'photos')) = 1, 'only the owner''s photo is in the story');
select tests.check((select public.get_trip_story('round2-link-01') -> 'moments' -> 0 -> 'photos' ->> 0) like '%/mine.jpg', 'and it is the right one');
select tests.check((select (public.get_trip_story('round2-link-01') -> 'cover' ->> 'total')::int) = 1, 'the cover only uses the owner''s photos');
select tests.check((select (public.get_story_meta('round2-link-01') ->> 'photos')::int) = 1, 'the preview only counts the owner''s photos');
reset role;

-- Your own moment may be in your other journey: two everyday journals that became one.
select tests.act_as('vera@round2.test');
select tests.remember('keep', gen_random_uuid());
select tests.remember('dup', gen_random_uuid());
select tests.remember('dupentry', gen_random_uuid());
insert into public.trips (id, user_id, title, trip_type) values
  (tests.id('keep'), auth.uid(), 'Everyday journal', 'everyday'), (tests.id('dup'), auth.uid(), 'Everyday journal', 'everyday');
insert into public.entries (id, trip_id, user_id, recorded_at, body) values (tests.id('dupentry'), tests.id('keep'), auth.uid(), now(), 'Moved');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('dup'), tests.id('dupentry'), auth.uid(), auth.uid() || '/' || tests.id('dup') || '/late.jpg', 'image/jpeg');
reset role;

-- 2. A crew admin can't swap the owner's photo for another of the owner's files, or pass a voice note off as one.
insert into public.trip_members (trip_id, user_id, role, added_by) values (tests.id('r2trip'), tests.uid('rex@round2.test'), 'admin', tests.uid('vera@round2.test'));
select tests.act_as('rex@round2.test');
update public.entry_media set storage_path = tests.uid('vera@round2.test') || '/' || tests.id('keep') || '/secret.jpg', mime_type = 'image/png' where id = tests.id('r2photo');
update public.entry_media set mime_type = 'image/jpeg' where trip_id = tests.id('r2trip') and mime_type like 'audio/%';
reset role;
select tests.check((select storage_path like '%/mine.jpg' and mime_type = 'image/jpeg' from public.entry_media where id = tests.id('r2photo')), 'a crew admin cannot swap the file');
select tests.check((select count(*) from public.entry_media where trip_id = tests.id('r2trip') and mime_type like 'audio/%') = 1, 'nor turn a voice note into a photo');
delete from public.trip_members where trip_id = tests.id('r2trip');
-- Its author still can (a photo gets its place in the cloud after it was added).
select tests.act_as('vera@round2.test');
update public.entry_media set storage_path = auth.uid() || '/' || tests.id('r2trip') || '/mine-again.jpg' where id = tests.id('r2photo');
reset role;
select tests.check((select storage_path like '%/mine-again.jpg' from public.entry_media where id = tests.id('r2photo')), 'the author can still set the file');

-- 3. Nobody can add a traveller without asking, or look one up, while crew is off.
select tests.act_as('rex@round2.test');
select tests.expect_error(format($$select * from public.add_trip_member(%L, 'vera_r', 'member')$$, tests.id('rextrip')), 'permission denied');
select tests.expect_error($$select * from public.find_traveller('vera_r')$$, 'permission denied');
select tests.expect_error(format($$select public.create_trip_invite(%L)$$, tests.id('rextrip')), 'permission denied');
select tests.expect_error($$select * from public.preview_trip_invite('0123456789abcdef')$$, 'permission denied');
select tests.expect_error($$select public.accept_trip_invite('0123456789abcdef')$$, 'permission denied');
select tests.check((select count(*) from public.profiles) = 1, 'and nobody else''s profile can be read');
select tests.check((select count(*) from public.my_trip_shares()) = 0, 'the app''s own question on every backup still works');
reset role;

-- 4. A stopped link stays stopped when an older edit arrives from a second phone (it sends the whole journey).
select tests.act_as('vera@round2.test');
update public.trips set visibility = 'private' where id = tests.id('r2trip') and share_id = 'round2-link-01';
insert into public.trips (id, user_id, title, visibility, share_id, updated_at)
  values (tests.id('r2trip'), auth.uid(), 'Vera in Goa, edited offline', 'link', 'round2-link-01', '2026-01-01T00:00:00Z')
  on conflict (id) do update set title = excluded.title, visibility = excluded.visibility, share_id = excluded.share_id, updated_at = excluded.updated_at;
reset role;
select tests.check((select visibility from public.trips where id = tests.id('r2trip')) = 'private', 'the older edit does not open the link again');
select tests.check((select title from public.trips where id = tests.id('r2trip')) = 'Vera in Goa, edited offline', 'the rest of the edit is kept');
select tests.check((select updated_at > '2026-02-01' from public.trips where id = tests.id('r2trip')), 'and that phone is told: the time is not the one it sent');
select tests.check(public.get_trip_story('round2-link-01') is null, 'the old link stays closed');
-- Sharing again makes a new link, which works; so does stopping that one.
select tests.act_as('vera@round2.test');
update public.trips set visibility = 'link', share_id = 'round2-link-02' where id = tests.id('r2trip');
select tests.check(public.get_trip_story('round2-link-02') is not null, 'sharing again works, with a new link');
insert into storage.objects (bucket_id, name) values ('story-cards', 'round2-link-02.jpg');
reset role;

-- 5. A moderator turns it off for good, picture included; a stranger can't touch the picture.
select tests.act_as('mo@round2.test');
select public.admin_disable_story('round2-link-02');
select tests.act_as('vera@round2.test');
update public.trips set visibility = 'link', share_id = 'round2-link-02', title = 'Vera in Goa' where id = tests.id('r2trip');
reset role;
select tests.check(public.get_trip_story('round2-link-02') is null, 'a story a moderator turned off stays off');
select tests.act_as('rex@round2.test');
delete from storage.objects where bucket_id = 'story-cards' and name = 'round2-link-02.jpg';
reset role;
select tests.check((select count(*) from storage.objects where bucket_id = 'story-cards' and name = 'round2-link-02.jpg') = 1, 'a stranger cannot remove the picture');
select tests.act_as('mo@round2.test');
delete from storage.objects where bucket_id = 'story-cards' and name = 'round2-link-02.jpg';
reset role;
select tests.check((select count(*) from storage.objects where bucket_id = 'story-cards' and name = 'round2-link-02.jpg') = 0, 'a moderator can');

-- 6. A suspension has a real end date, and "nothing" doesn't lift one.
select tests.act_as('mo@round2.test');
select public.admin_set_suspended(tests.uid('rex@round2.test'), true);
select tests.expect_error(format($$select public.admin_set_suspended(%L, null)$$, tests.uid('rex@round2.test')), 'whether to suspend');
reset role;
select tests.check((select isfinite(banned_until) and banned_until > now() + interval '99 years' from auth.users where id = tests.uid('rex@round2.test')), 'suspended for a hundred years');

-- 7. A deleted account's leftover sign-in can't save a public profile photo.
delete from auth.users where email = 'rex@round2.test';
select tests.act_as('rex@round2.test');
select tests.expect_error($$insert into storage.objects (bucket_id, name) values ('avatars', auth.uid() || '/late.jpg')$$, 'row-level security');
select tests.act_as('vera@round2.test');
insert into storage.objects (bucket_id, name) values ('avatars', auth.uid() || '/face.jpg');
reset role;
delete from storage.objects where bucket_id = 'avatars' and name like tests.uid('vera@round2.test') || '/%';

\o
select 'security round 2 tests passed' as result;
