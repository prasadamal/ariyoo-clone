\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
-- A live-location link that has ended keeps no position, and is deleted a day later. Uses helpers from
-- earlier files.
reset role;
select tests.remember('pruner', id) from public.profiles order by created_at limit 1;
delete from public.live_shares;

insert into public.live_shares (id, user_id, label, latitude, longitude, accuracy_m, expires_at) values
  ('11111111-1111-4111-8111-111111111111', tests.id('pruner'), 'On now', 9.93, 76.26, 12, now() + interval '2 hours'),
  ('22222222-2222-4222-8222-222222222222', tests.id('pruner'), 'Stopped', 9.93, 76.26, 12, now() + interval '2 hours'),
  ('33333333-3333-4333-8333-333333333333', tests.id('pruner'), 'Ran out', 9.93, 76.26, 12, now() + interval '2 hours');

-- "Stop sharing", as every app version sends it: only the end time moves.
update public.live_shares set expires_at = now() where id = '22222222-2222-4222-8222-222222222222';
select tests.check((select latitude is null and longitude is null and accuracy_m is null from public.live_shares where label = 'Stopped'), 'stopping a link clears its last position');
-- A late update from the phone doesn't bring it back.
update public.live_shares set latitude = 10, longitude = 77, accuracy_m = 5 where id = '22222222-2222-4222-8222-222222222222';
select tests.check((select latitude is null and longitude is null and accuracy_m is null from public.live_shares where label = 'Stopped'), 'an ended link takes no new position');
-- A link that is on keeps working.
update public.live_shares set latitude = 10, longitude = 77 where id = '11111111-1111-4111-8111-111111111111';
select tests.check((select latitude = 10 and longitude = 77 from public.live_shares where label = 'On now'), 'a link that is on moves');

-- The nightly clean-up: gone a day after the end, not before.
alter table public.live_shares disable trigger live_shares_touch;
update public.live_shares set created_at = now() - interval '30 hours', expires_at = now() - interval '25 hours' where label = 'Ran out';
alter table public.live_shares enable trigger live_shares_touch;
select public.prune_app_events();
select tests.check((select string_agg(label, ', ' order by label) from public.live_shares) = 'On now, Stopped', 'only links that ended over a day ago are deleted');
delete from public.live_shares;
