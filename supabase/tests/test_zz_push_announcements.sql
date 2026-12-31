\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
-- Notifications from the owner (20261231150000_push_announcements.sql): who may send, to whom, and never twice.
-- Cast: Nora is the admin. Omar and Pia have News from Wayfare on; Raj is suspended; Sana never switched it on.
reset role;
grant usage on schema tests to service_role;
grant execute on all functions in schema tests to service_role;
insert into auth.users (email, raw_user_meta_data) values
  ('nora@push.test', '{"display_name":"Nora","username":"pu_nora"}'),
  ('omar@push.test', '{"display_name":"Omar","username":"pu_omar"}'),
  ('pia@push.test', '{"display_name":"Pia","username":"pu_pia"}'),
  ('raj@push.test', '{"display_name":"Raj","username":"pu_raj"}'),
  ('sana@push.test', '{"display_name":"Sana","username":"pu_sana"}');
insert into tests.users select email, id from auth.users where email like '%@push.test';
-- Other tests' phones don't count here.
delete from public.push_tokens;
delete from public.push_announcements;
insert into public.admin_users (user_id) values (tests.uid('nora@push.test'));

-- 1. Signing up. Phones and browsers, one person per device, ten devices at most, nothing without an account.
select tests.act_as('omar@push.test');
select public.register_push_token('ExponentPushToken[omar]', 'android');
select public.register_push_token('webpush:' || repeat('a', 900), 'web');
select tests.expect_error($$select public.register_push_token('webpush:' || repeat('a', 2000), 'web')$$, 'invalid push token');
select tests.expect_error($$select public.register_push_token('webpush:not an address', 'web')$$, 'invalid push token');
select tests.expect_error($$select public.register_push_token('ExponentPushToken[' || repeat('a', 300) || ']', 'android')$$, 'invalid push token');
select tests.act_as('pia@push.test');
select public.register_push_token('ExponentPushToken[pia' || g || ']', 'android') from generate_series(1, 12) g;
reset role;
select tests.check((select count(*) from public.push_tokens where user_id = tests.uid('pia@push.test')) = 10, 'ten devices at most');
delete from public.push_tokens where user_id = tests.uid('pia@push.test') and token <> 'ExponentPushToken[pia12]';
select tests.check((select count(*) from public.push_tokens where user_id = tests.uid('pia@push.test')) = 1, 'the newest one is kept');
select tests.act_as('raj@push.test');
select public.register_push_token('ExponentPushToken[raj]', 'android');
reset role;
update auth.users set banned_until = now() + interval '1 year' where id = tests.uid('raj@push.test');

-- 2. Admins only, and nobody reads the table or the addresses.
select tests.act_as('omar@push.test');
select tests.expect_error($$select public.admin_push_overview()$$, 'Admins only');
select tests.expect_error($$select public.admin_push_note('everyone', 'Hi', 'There', 2)$$, 'Admins only');
select tests.expect_error($$select * from public.push_announcements$$, 'permission denied');
select tests.act_as('nora@push.test');
select tests.expect_error($$select * from public.push_announcements$$, 'permission denied');
select tests.expect_error($$select * from public._push_reachable()$$, 'permission denied');
select tests.expect_error($$select public._push_start(1)$$, 'permission denied');
select tests.check(not has_function_privilege('anon', 'public.admin_push_note(text, text, text, int)', 'execute'), 'not without signing in');

-- 3. Who would get it: not the suspended one, no addresses in the answer.
select tests.check((public.admin_push_overview() ->> 'people')::int = 2, 'two people');
select tests.check((public.admin_push_overview() ->> 'phones')::int = 2 and (public.admin_push_overview() ->> 'browsers')::int = 1, 'two phones and a browser');
select tests.check(public.admin_push_overview()::text !~ 'ExponentPushToken|webpush', 'no push addresses');
select tests.check(public.admin_push_overview()::text !~ 'Raj|Sana', 'only people it would reach');

-- 4. First on the admin's own phone.
select tests.expect_error($$select public.admin_push_note('test', 'News', 'Clips are here.')$$, 'Switch on News from Wayfare');
select public.register_push_token('ExponentPushToken[nora]', 'android');
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Clips are here.', 3)$$, 'on your own phone first');
select tests.expect_error($$select public.admin_push_note('test', ' ', 'x')$$, 'Write a title');
select tests.expect_error($$select public.admin_push_note('test', repeat('x', 61), 'x')$$, 'Write a title');
select tests.expect_error($$select public.admin_push_note('friends', 'x', 'x')$$, 'Unknown audience');
create temp table push_ids (what text primary key, id bigint);
grant all on push_ids to authenticated, service_role;
insert into push_ids select 'test', public.admin_push_note('test', 'News', 'Clips are here.');
-- Noted isn't arrived.
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Clips are here.', 3)$$, 'on your own phone first');
reset role;
set role service_role;
select tests.check(public._push_start((select id from push_ids where what = 'test')) -> 'tokens' = '["ExponentPushToken[nora]"]'::jsonb, 'a try-out goes to the admin only');
select tests.expect_error($$select public._push_start((select id from push_ids where what = 'test'))$$, 'Already sent');
update public.push_announcements set status = 'sent', accepted = 1, receipts = '{"ok":0,"refused":1}' where id = (select id from push_ids where what = 'test');
reset role;
select tests.act_as('nora@push.test');
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Clips are here.', 3)$$, 'on your own phone first');
reset role;
-- Only a browser got it, as Expo has no key for the phones: that opens nothing either.
update public.push_announcements set accepted = 1, refused = 1, errors = '{"InvalidCredentials":1}', receipts = null where id = (select id from push_ids where what = 'test');
select tests.act_as('nora@push.test');
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Clips are here.', 3)$$, 'on your own phone first');
select tests.check(not (public.admin_push_overview() -> 'history' -> 0 ->> 'arrived')::boolean, 'the page knows it did not arrive');
reset role;
update public.push_announcements set refused = 0, errors = '{}', receipts = '{"ok":1,"refused":0}' where id = (select id from push_ids where what = 'test');

-- 5. Then to everyone, once.
select tests.act_as('nora@push.test');
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Other words.', 3)$$, 'on your own phone first');
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Clips are here.', 2)$$, 'It would reach 3 now, not 2');
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Clips are here.')$$, 'It would reach 3 now, not 0');
insert into push_ids select 'all', public.admin_push_note('everyone', 'News', 'Clips are here.', 3);
select tests.expect_error($$select public.admin_push_note('everyone', ' news ', 'CLIPS  are here.', 3)$$, 'went to everyone before');
reset role;
set role service_role;
select tests.check(jsonb_array_length(public._push_start((select id from push_ids where what = 'all')) -> 'tokens') = 4, 'four devices of three people');
reset role;
-- Two at the same moment: the index stops the second, whatever the function saw.
select tests.expect_error($$insert into public.push_announcements (audience, title, body, content_key) select audience, title, body, content_key from public.push_announcements where audience = 'everyone'$$, 'duplicate key');
-- It reached nobody: the same words may go again.
update public.push_announcements set status = 'failed' where id = (select id from push_ids where what = 'all');
select tests.act_as('nora@push.test');
select tests.check(public.admin_push_note('everyone', 'News', 'Clips are here.', 3) > 0, 'again after a send that reached nobody');
select tests.check(jsonb_array_length(public.admin_push_overview() -> 'history') = 3, 'what was sent is kept');

-- 6. A try-out from yesterday no longer counts; deleting an account takes its devices along.
reset role;
update public.push_announcements set status = 'failed' where audience = 'everyone';
update public.push_announcements set created_at = now() - interval '25 hours' where audience = 'test';
select tests.act_as('nora@push.test');
select tests.expect_error($$select public.admin_push_note('everyone', 'News', 'Clips are here.', 3)$$, 'on your own phone first');
reset role;
delete from auth.users where email = 'pia@push.test';
select tests.act_as('nora@push.test');
select tests.check((public.admin_push_overview() ->> 'people')::int = 2, 'a deleted account gets nothing');
reset role;
delete from public.admin_users where user_id = tests.uid('nora@push.test');
\o
