\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
-- A journey admin cannot pull the owner's moments, expenses, plans or photos into their own
-- journey (found by the chained test-account data, 1 Dec 2026). Uses helpers from earlier files.
reset role;
-- Crew is off on the server until it launches: switch it on for this test.
\ir crew_on.sql
insert into auth.users (email, raw_user_meta_data) values
  ('owner@stay.test', '{"display_name":"Owner","username":"stay_owner"}'),
  ('admin@stay.test', '{"display_name":"Admin","username":"stay_admin"}');
insert into tests.users select email, id from auth.users where email like '%@stay.test';

select tests.act_as('owner@stay.test');
select tests.remember('stay_trip', gen_random_uuid());
select tests.remember('stay_trip2', gen_random_uuid());
select tests.remember('stay_entry', gen_random_uuid());
select tests.remember('stay_own_entry', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('stay_trip'), auth.uid(), 'Shared'), (tests.id('stay_trip2'), auth.uid(), 'Owner second');
insert into public.entries (id, trip_id, user_id, body) values (tests.id('stay_entry'), tests.id('stay_trip'), auth.uid(), 'owner moment');
insert into public.expenses (trip_id, user_id, amount) values (tests.id('stay_trip'), auth.uid(), 10);
insert into public.itinerary_items (trip_id, user_id, title) values (tests.id('stay_trip'), auth.uid(), 'plan');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path)
  values (tests.id('stay_trip'), tests.id('stay_entry'), auth.uid(), auth.uid() || '/' || tests.id('stay_trip') || '/m.jpg');
select public.add_trip_member(tests.id('stay_trip'), 'stay_admin', 'admin');

select tests.act_as('admin@stay.test');
select tests.remember('admin_trip', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('admin_trip'), auth.uid(), 'Admin own');
insert into public.entries (id, trip_id, user_id, body) values (tests.id('stay_own_entry'), tests.id('stay_trip'), auth.uid(), 'admin moment');
select tests.expect_error(format('update public.entries set trip_id = %L where id = %L', tests.id('admin_trip'), tests.id('stay_entry')), 'owner can move');
select tests.expect_error(format('update public.expenses set trip_id = %L where trip_id = %L', tests.id('admin_trip'), tests.id('stay_trip')), 'owner can move');
select tests.expect_error(format('update public.itinerary_items set trip_id = %L where trip_id = %L', tests.id('admin_trip'), tests.id('stay_trip')), 'owner can move');
select tests.expect_error(format('update public.entry_media set trip_id = %L where trip_id = %L', tests.id('admin_trip'), tests.id('stay_trip')), 'owner can move');
-- Editing in place still works, and an admin may move their own moment.
update public.entries set body = 'edited by admin' where id = tests.id('stay_entry');
select tests.check((select body from public.entries where id = tests.id('stay_entry')) = 'edited by admin', 'admin edits in place');
update public.entries set trip_id = tests.id('admin_trip') where id = tests.id('stay_own_entry');
select tests.check((select trip_id from public.entries where id = tests.id('stay_own_entry')) = tests.id('admin_trip'), 'admin moves own moment');

select tests.act_as('owner@stay.test');
select tests.check((select count(*) from public.entries where trip_id = tests.id('stay_trip') and user_id = auth.uid()) = 1, 'owner keeps moment');
select tests.check((select count(*) from public.expenses where trip_id = tests.id('stay_trip')) = 1, 'owner keeps expense');
-- The owner can still move rows between their journeys (everyday journal merge).
update public.entries set trip_id = tests.id('stay_trip2') where id = tests.id('stay_entry');
select tests.check((select trip_id from public.entries where id = tests.id('stay_entry')) = tests.id('stay_trip2'), 'owner moves own moment');
reset role;
\o
select 'crew rows stay in their journey: passed' as result;
