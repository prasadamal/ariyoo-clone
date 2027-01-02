-- The admin app's functions: nobody but an admin, nothing private comes back, and everything is written down.
-- Cast: Lena keeps a private journey and shares another, Tom reports her, Ida is the admin. All made up.
\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
reset role;
\ir ../migrations/20270103090000_admin_app.sql
\o /dev/null

insert into auth.users (email, raw_user_meta_data) values
  ('lena@control.test', '{"display_name":"Lena Kurien","username":"lena_c"}'),
  ('tom@control.test', '{"display_name":"Tom","username":"tom_c"}'),
  ('ida@control.test', '{"display_name":"Ida","username":"ida_c"}');
insert into tests.users select email, id from auth.users where email like '%@control.test';
insert into public.admin_users (user_id) values (tests.uid('ida@control.test'));
insert into auth.identities (user_id, provider) values (tests.uid('lena@control.test'), 'google');
insert into auth.sessions (user_id) values (tests.uid('lena@control.test')), (tests.uid('lena@control.test')), (tests.uid('tom@control.test'));
insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[lena-control]', tests.uid('lena@control.test'), 'android');
update public.profiles set bio = 'Hills and chai', avatar_path = id || '/me.jpg', last_active_at = now() where id = tests.uid('lena@control.test');

select tests.act_as('lena@control.test');
select tests.remember('c-private', gen_random_uuid());
select tests.remember('c-shared', gen_random_uuid());
select tests.remember('c-entry', gen_random_uuid());
insert into public.trips (id, user_id, title, destination) values (tests.id('c-private'), auth.uid(), 'Secret getaway', 'Hidden Valley');
insert into public.trips (id, user_id, title, visibility, share_id) values (tests.id('c-shared'), auth.uid(), 'Shared hike', 'link', 'control-link-01');
insert into public.entries (id, trip_id, user_id, recorded_at, body, place_name, latitude, longitude)
  values (tests.id('c-entry'), tests.id('c-private'), auth.uid(), now(), 'Nobody may read this', 'Quiet Lake', 11.11, 76.76);
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('c-private'), tests.id('c-entry'), auth.uid(), auth.uid() || '/' || tests.id('c-private') || '/one.jpg', 'image/jpeg');
reset role;
insert into public.app_feedback (device_id, message, user_id) values ('device-control-1', 'The map is slow', tests.uid('lena@control.test'));
insert into public.reports (reporter_id, target_type, target_id, reason, details)
  values (tests.uid('tom@control.test'), 'profile', tests.uid('lena@control.test'), 'impersonation', 'That is not Lena');
select tests.remember('c-report', (select id from public.reports where reporter_id = tests.uid('tom@control.test')));
insert into public.place_tips (id, user_id, place_key, body) values (gen_random_uuid(), tests.uid('tom@control.test'), 'munnar', 'Rude words here');
insert into public.reports (reporter_id, target_type, target_id, reason)
  select tests.uid('lena@control.test'), 'tip', id, 'harassment' from public.place_tips where body = 'Rude words here';
select tests.remember('c-tip-report', (select id from public.reports where target_type = 'tip' and reporter_id = tests.uid('lena@control.test')));
truncate public.admin_log;

-- Nobody but an admin: each function, signed in and not.
create temp table asks (ask text);
grant all on asks to anon, authenticated;
insert into asks values
  ('select public.admin_people()'), ('select public.admin_reports_full()'), ('select * from public.admin_log_list()'),
  (format('select public.admin_hide_reported(%L, true)', tests.id('c-tip-report'))),
  (format('select public.admin_person(%L)', tests.uid('lena@control.test'))),
  (format('select public.admin_person_edit(%L, ''taken'')', tests.uid('lena@control.test'))),
  (format('select public.admin_person_picture_off(%L)', tests.uid('lena@control.test'))),
  (format('select public.admin_person_stop_links(%L)', tests.uid('lena@control.test'))),
  (format('select public.admin_person_sign_out(%L)', tests.uid('lena@control.test'))),
  (format('select public.admin_person_remove_start(%L, ''lena_c'')', tests.uid('lena@control.test')));
select tests.act_as('tom@control.test');
select tests.expect_error(ask, 'Admins only') from asks;
select tests.expect_error('select * from public.admin_log', 'permission denied');
select tests.expect_error($$select public._admin_note('made_up')$$, 'permission denied');
select tests.expect_error(format('select public._admin_person(%L)', tests.uid('lena@control.test')), 'permission denied');
select tests.expect_error(format('select public._reported_thing(''profile'', %L)', tests.uid('lena@control.test')), 'permission denied');
select tests.expect_error(format('select public._sign_out(%L)', tests.uid('lena@control.test')), 'permission denied');
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select tests.expect_error(ask, 'permission denied') from asks;
reset role;
select tests.check((select count(*) from auth.sessions where user_id = tests.uid('lena@control.test')) = 2 and (select username from public.profiles where id = tests.uid('lena@control.test')) = 'lena_c', 'none of those did anything');
select tests.check((select count(*) from public.admin_log) = 0, 'and nothing is in the log');

-- Finding people.
select tests.act_as('ida@control.test');
select tests.check((select jsonb_agg(p ->> 'username') from jsonb_array_elements(public.admin_people('@lena') -> 'people') p) = '["lena_c"]', 'by username, as the app writes it');
select tests.check((public.admin_people('KURIEN') ->> 'total')::int = 1, 'by name');
select tests.check((public.admin_people('tom@control.test') -> 'people' -> 0 ->> 'username') = 'tom_c', 'by email address');
select tests.check((public.admin_people('''; drop table public.trips; --') ->> 'total')::int = 0, 'anything can be typed');
select tests.check((public.admin_people('_control', 'all') ->> 'total')::int = 0, 'an underscore is an underscore');
select tests.check((public.admin_people('control.test', 'active') ->> 'total')::int = 1 and (public.admin_people('control.test', 'suspended') ->> 'total')::int = 0, 'by what they are');
select tests.check(jsonb_array_length(public.admin_people('control.test', 'all', 2, 0) -> 'people') = 2 and jsonb_array_length(public.admin_people('control.test', 'all', 2, 2) -> 'people') = 1, 'page by page');

-- One person: the account and numbers, and not one word of the journal.
create temp table seen (j jsonb);
grant all on seen to authenticated;
insert into seen select public.admin_person(tests.uid('lena@control.test'));
select tests.check((select j ->> 'email' = 'lena@control.test' and j -> 'signs_in_with' = '["google"]' and not (j ->> 'suspended')::boolean from seen), 'the account');
select tests.check((select (j -> 'numbers' ->> 'journeys')::int = 2 and (j -> 'numbers' ->> 'photos')::int = 1 and (j -> 'numbers' ->> 'shared_links')::int = 1 and (j -> 'numbers' ->> 'sessions')::int = 2 from seen), 'the numbers');
select tests.check((select j -> 'reports' -> 0 ->> 'details' = 'That is not Lena' and j -> 'feedback' -> 0 ->> 'message' = 'The map is slow' from seen), 'what was reported and what was written to us');
select tests.check(not exists (select 1 from seen, unnest(array['Secret', 'Hidden Valley', 'Nobody may read', 'Quiet Lake', '11.11', '76.76', 'one.jpg', 'Shared hike', 'control-link-01', 'ExponentPushToken']) w where j::text like '%' || w || '%'), 'nothing of the journeys, not even a title or a link');
select tests.expect_error('select public.admin_person(gen_random_uuid())', 'No such user');
select tests.check((select count(*) from public.entries where user_id = tests.uid('lena@control.test')) + (select count(*) from public.trips where user_id = tests.uid('lena@control.test')) = 0, 'and the tables themselves stay closed to an admin');

-- Reports say who and what.
select tests.check((select r ->> 'details' = 'That is not Lena' and r -> 'reporter' ->> 'username' = 'tom_c' and r -> 'reported' ->> 'username' = 'lena_c' and r ->> 'words' = 'Hills and chai'
  from jsonb_array_elements(public.admin_reports_full()) r where r ->> 'id' = tests.id('c-report')::text), 'a reported person');
select tests.check((select r -> 'reported' ->> 'username' = 'tom_c' and r ->> 'words' = 'Rude words here' and not (r ->> 'hidden')::boolean
  from jsonb_array_elements(public.admin_reports_full()) r where r ->> 'id' = tests.id('c-tip-report')::text), 'a reported tip');
select public.admin_hide_reported(tests.id('c-tip-report'), true);
select tests.check((select (r ->> 'hidden')::boolean from jsonb_array_elements(public.admin_reports_full()) r where r ->> 'id' = tests.id('c-tip-report')::text), 'hidden');
select tests.expect_error(format('select public.admin_hide_reported(%L, true)', tests.id('c-report')), 'Nothing to hide');
select public.admin_report_set(tests.id('c-report'), 'reviewed');
select tests.check(not exists (select 1 from jsonb_array_elements(public.admin_reports_full('open')) r where r ->> 'id' = tests.id('c-report')::text)
  and exists (select 1 from jsonb_array_elements(public.admin_reports_full('all')) r where r ->> 'id' = tests.id('c-report')::text), 'a closed report is under "all"');

-- Correcting a profile.
select tests.check((public.admin_person_edit(tests.uid('lena@control.test'), ' Lena.K ', null, '') ->> 'username') = 'lena.k', 'a new username');
select tests.expect_error(format('select public.admin_person_edit(%L, ''tom_c'')', tests.uid('lena@control.test')), 'has this username already');
select tests.expect_error(format('select public.admin_person_edit(%L, ''No Spaces'')', tests.uid('lena@control.test')), '3 to 24');
select tests.expect_error(format('select public.admin_person_edit(%L, null, repeat(''x'', 61))', tests.uid('lena@control.test')), 'too long');
select public.admin_person_edit(tests.uid('lena@control.test'), 'lena.k', 'Lena Kurien', ''); -- nothing new: not in the log
select tests.check((public.admin_person_picture_off(tests.uid('lena@control.test')) ->> 'avatar') is null, 'the picture is off');

-- Stopping links, signing out.
select tests.check((public.admin_person_stop_links(tests.uid('lena@control.test')) -> 'share_ids') = '["control-link-01"]', 'the links stop');
reset role;
select tests.check((select display_name = 'Lena Kurien' and bio is null and username = 'lena.k' from public.profiles where id = tests.uid('lena@control.test')), 'only what was changed changed');
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select tests.check(public.get_trip_story('control-link-01') is null, 'the stopped link no longer opens');
reset role;
select tests.act_as('ida@control.test');
select tests.check((select (j -> 'numbers' ->> 'sessions')::int = 0 and (j -> 'numbers' ->> 'devices')::int = 0 from public.admin_person_sign_out(tests.uid('lena@control.test')) j), 'signed out everywhere');
reset role;
select tests.check((select count(*) from auth.sessions where user_id = tests.uid('tom@control.test')) = 1, 'nobody else is');

-- Removing: only with the username, never an admin.
select tests.act_as('ida@control.test');
select tests.expect_error(format('select public.admin_person_remove_start(%L, ''lena_c'')', tests.uid('lena@control.test')), 'isn''t this person');
select tests.expect_error(format('select public.admin_person_remove_start(%L, '''')', tests.uid('lena@control.test')), 'isn''t this person');
select tests.expect_error(format('select public.admin_person_remove_start(%L, ''ida_c'')', tests.uid('ida@control.test')), 'can''t be removed');
select tests.check((public.admin_person_remove_start(tests.uid('lena@control.test'), '@Lena.K', 'Asked by email') -> 'share_ids') = '["control-link-01"]', 'the link''s picture is named, to be removed too');
select tests.check((public.admin_people('lena.k', 'suspended') ->> 'total')::int = 1, 'from then on they can''t sign in');

-- The log: what was done, never with names or words.
select tests.check((select string_agg(action, ' ' order by id) from public.admin_log_list()) =
  'person_view reported_hide report_set person_edit person_picture_off person_links_stop person_sign_out person_remove', 'everything is in the log, in order');
select tests.check((select details from public.admin_log_list() where action = 'person_edit') = '{"fields": ["username", "bio"]}', 'with the names of the fields only');
select tests.check((select count(*) from public.admin_log_list((select min(id) + 2 from public.admin_log_list()))) = 2, 'and page by page');
select public.admin_set_suspended(tests.uid('tom@control.test'), true);
select public.admin_set_suspended(tests.uid('tom@control.test'), false);
select public.admin_announce('Hello', 'info', 1);
select public.admin_announce_clear();
select tests.check((select string_agg(action, ' ' order by id desc) from (select * from public.admin_log_list() limit 4) l) = 'banner_clear banner person_restore person_suspend', 'the older actions are written down too');

-- Storage: an admin may remove a profile picture, and can't see or remove a journal's.
reset role;
insert into storage.buckets (id, name) values ('avatars', 'avatars'), ('entry-media', 'entry-media') on conflict do nothing;
insert into storage.objects (bucket_id, name) values ('avatars', tests.uid('lena@control.test') || '/me.jpg'), ('entry-media', tests.uid('lena@control.test') || '/t/one.jpg');
select tests.act_as('ida@control.test');
select tests.check((select string_agg(bucket_id, ',') from storage.objects where name like tests.uid('lena@control.test') || '/%') = 'avatars', 'an admin sees the public picture, not the journal''s');
delete from storage.objects where name like tests.uid('lena@control.test') || '/%';
select tests.act_as('tom@control.test');
select tests.check((select count(*) from storage.objects where name like tests.uid('lena@control.test') || '/%') = 0, 'others see neither');
reset role;
select tests.check((select string_agg(bucket_id, ',') from storage.objects where name like tests.uid('lena@control.test') || '/%') = 'entry-media', 'and removes only that one');

delete from storage.objects where name like tests.uid('lena@control.test') || '/%';
delete from public.app_announcements;
delete from public.app_feedback where device_id = 'device-control-1';
delete from public.admin_users;
delete from auth.users where email like '%@control.test';
truncate public.admin_log;
\o
\pset tuples_only on
select 'admin app tests passed' as result;
