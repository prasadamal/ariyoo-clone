\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
-- Usage counts, crash reports and feedback sent without an account are capped per install and per
-- day, so nobody can fill the database. Uses helpers from earlier files.
reset role;
delete from public.app_events;
delete from public.app_feedback;
delete from public.app_ingest_daily;

set role anon;
-- One install: 200 usage events an hour, then refused; a whole batch over the limit is refused.
insert into public.app_events (device_id, kind, name)
  select 'flood-device-1', 'event', 'app_open' from generate_series(1, 200);
select tests.expect_error($$insert into public.app_events (device_id, kind, name) values ('flood-device-1', 'event', 'app_open')$$, 'rate limit');
select tests.expect_error($$insert into public.app_events (device_id, kind, name) select 'flood-device-2', 'event', 'x' from generate_series(1, 201)$$, 'rate limit');
-- Crash reports have their own, smaller limit; other installs are not affected.
insert into public.app_events (device_id, kind, name, detail)
  select 'flood-device-1', 'error', 'TypeError', 'boom' from generate_series(1, 20);
select tests.expect_error($$insert into public.app_events (device_id, kind, name) values ('flood-device-1', 'error', 'TypeError')$$, 'rate limit');
insert into public.app_events (device_id, kind, name) values ('quiet-device-1', 'event', 'app_open');
-- Feedback: 5 an hour per install.
insert into public.app_feedback (device_id, message) select 'flood-device-1', 'hi ' || g from generate_series(1, 5) g;
select tests.expect_error($$insert into public.app_feedback (device_id, message) values ('flood-device-1', 'one more')$$, 'rate limit');
insert into public.app_feedback (device_id, message) values ('quiet-device-1', 'Love it');

reset role;
select tests.check((select count(*) from public.app_events where device_id = 'flood-device-1') = 220, 'the allowed rows were kept');
select tests.check((select count(*) from public.app_events where device_id = 'flood-device-2') = 0, 'a refused batch keeps nothing');
select tests.check((select n from public.app_ingest_daily where day = current_date and bucket = 'event') = 201, 'the daily count matches what was kept');
-- The rate-limit tables and functions are closed to the app.
set role anon;
select tests.expect_error($$select * from public.app_ingest_daily$$, 'permission denied');
select tests.expect_error($$select public.prune_app_events()$$, 'permission denied');
select tests.expect_error($$select * from public.ci_signup_approvals$$, 'permission denied');
reset role;

-- The daily limit for everyone together (here: pretend today is nearly full).
update public.app_ingest_daily set n = 20000 where day = current_date and bucket = 'event';
set role anon;
select tests.expect_error($$insert into public.app_events (device_id, kind, name) values ('fresh-device-9', 'event', 'app_open')$$, 'daily');
reset role;
select tests.check((select n from public.app_ingest_daily where day = current_date and bucket = 'event') = 20000, 'a refused row does not move the counter');

-- Clean-up: usage events go after 90 days, crash reports after 30, and only those.
delete from public.app_ingest_daily;
insert into public.app_events (device_id, kind, name, created_at) values
  ('old-device-1', 'event', 'app_open', now() - interval '91 days'),
  ('old-device-1', 'event', 'app_open', now() - interval '89 days'),
  ('old-device-1', 'error', 'TypeError', now() - interval '31 days'),
  ('old-device-1', 'error', 'TypeError', now() - interval '29 days');
select tests.check(public.prune_app_events() = 2, 'only the old rows are deleted');
select tests.check((select count(*) from public.app_events where device_id = 'old-device-1') = 2, 'newer rows stay');

-- Phone-check approvals only take ci- test addresses.
select tests.expect_error($$insert into public.ci_signup_approvals (email, expires_at) values ('someone@gmail.com', now())$$, 'check');
insert into public.ci_signup_approvals (email, expires_at) values ('ci-1234567890@example.com', now() + interval '1 hour');

delete from public.app_events;
delete from public.app_feedback;
delete from public.app_ingest_daily;
delete from public.ci_signup_approvals;
\o
select 'app ingest limit tests passed' as result;
