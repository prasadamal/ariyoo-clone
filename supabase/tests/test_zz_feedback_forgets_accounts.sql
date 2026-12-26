-- Feedback of a deleted account: the message stays, the account's id and reply address go.
\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
reset role;

insert into auth.users (email, raw_user_meta_data) values
  ('leaves@feedback.test', '{"display_name":"Leena","username":"leena_f"}'),
  ('stays@feedback.test', '{"display_name":"Sunil","username":"sunil_f"}');
insert into tests.users select email, id from auth.users where email like '%@feedback.test';

select tests.act_as('leaves@feedback.test');
insert into public.app_feedback (device_id, message, contact) values ('device-leaves', 'The map is slow', 'leaves@feedback.test');
select tests.act_as('stays@feedback.test');
insert into public.app_feedback (device_id, message, contact) values ('device-stays1', 'Love the diary', 'stays@feedback.test');
reset role;
-- Someone without an account who asked for a reply.
insert into public.app_feedback (device_id, message, contact, user_id) values ('device-guest1', 'Can I print it?', 'guest@feedback.test', null);

select tests.act_as('leaves@feedback.test');
select public.delete_my_account();
reset role;

select tests.check(
  (select message = 'The map is slow' and contact is null and user_id is null from public.app_feedback where device_id = 'device-leaves'),
  'a deleted account''s feedback keeps the message only');
select tests.check(
  (select contact = 'stays@feedback.test' and user_id is not null from public.app_feedback where device_id = 'device-stays1'),
  'other people''s feedback is untouched');
-- Marking it as handled, as the admin page does, doesn't clear a reply address.
update public.app_feedback set handled_at = now() where device_id in ('device-stays1', 'device-guest1');
select tests.check(
  (select count(*) = 2 from public.app_feedback where device_id in ('device-stays1', 'device-guest1') and contact is not null),
  'a reply address stays while its writer has an account, or never had one');
