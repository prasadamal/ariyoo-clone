\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
-- Trip friends (20261225090000_trip_friends.sql): the owner's switch, asking from the trip link page,
-- Allow / Not now, adding by username, what an editor may read and change, and the ways it can go wrong.
-- Cast: Odile owns the trip, Fern asks and is allowed, Sly is a stranger who is told Not now and tries
-- again, Bo is blocked by Odile, Ula is added by username, Max is a crew member (view only).
-- Uses the helpers from test_trips_shared.sql.
reset role;
insert into auth.users (email, raw_user_meta_data) values
  ('odile@friends.test', '{"display_name":"Odile Owner","username":"tf_odile"}'),
  ('fern@friends.test', '{"display_name":"Fern Friend","username":"tf_fern"}'),
  ('sly@friends.test', '{"display_name":"Sly","username":"tf_sly"}'),
  ('sly2@friends.test', '{"display_name":"Sly Again","username":"tf_sly2"}'),
  ('bo@friends.test', '{"display_name":"Bo","username":"tf_bo"}'),
  ('ula@friends.test', '{"display_name":"Ula","username":"tf_ula"}'),
  ('max@friends.test', '{"display_name":"Max","username":"tf_max"}');
insert into tests.users select email, id from auth.users where email like '%@friends.test';
-- Twenty more people for the flood test.
insert into auth.users (email, raw_user_meta_data)
  select 'crowd' || g || '@friends.test', json_build_object('username', 'tf_crowd' || g)::jsonb from generate_series(1, 20) g;
insert into tests.users select email, id from auth.users where email like 'crowd%@friends.test';
insert into public.blocks (blocker_id, blocked_id) values (tests.uid('odile@friends.test'), tests.uid('bo@friends.test'));

-- Odile's shared trip, with a moment, an expense, a plan item and notes.
select tests.act_as('odile@friends.test');
select tests.remember('tf_trip', gen_random_uuid());
select tests.remember('tf_owner_entry', gen_random_uuid());
insert into public.trips (id, user_id, title, share_id, visibility, notes, budget_total)
  values (tests.id('tf_trip'), auth.uid(), 'Goa', 'tf-share-goa-1', 'link', 'Wi-Fi: secret', 25000);
insert into public.entries (id, trip_id, user_id, body) values (tests.id('tf_owner_entry'), tests.id('tf_trip'), auth.uid(), 'owner moment');
insert into public.expenses (trip_id, user_id, amount) values (tests.id('tf_trip'), auth.uid(), 1450);
insert into public.itinerary_items (trip_id, user_id, title) values (tests.id('tf_trip'), auth.uid(), 'Dudhsagar');
select public.add_trip_member(tests.id('tf_trip'), 'tf_max', 'member');

-- 1. Off by default: the page shows no line and nobody can ask.
reset role;
select tests.check((public.get_trip_story('tf-share-goa-1') ->> 'friends_can_ask')::boolean = false, 'switch off by default');
select tests.act_as('fern@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'closed', 'cannot ask while the switch is off');
select tests.check((public.story_access('tf-share-goa-1') ->> 'can_ask')::boolean = false, 'no ask line for a signed-in visitor while off');
select tests.check(public.story_access('tf-share-goa-1') ->> 'trip_id' is null, 'a visitor is not told the trip id');

-- 2. Only the owner turns it on.
select tests.expect_error(format('select public.set_trip_friends_can_ask(%L, true)', tests.id('tf_trip')), 'Only the owner');
select tests.act_as('max@friends.test');
select tests.expect_error(format('select public.set_trip_friends_can_ask(%L, true)', tests.id('tf_trip')), 'Only the owner');
select tests.act_as('odile@friends.test');
select public.set_trip_friends_can_ask(tests.id('tf_trip'), true);
reset role;
select tests.check((public.get_trip_story('tf-share-goa-1') ->> 'friends_can_ask')::boolean, 'the page shows the line once on');

-- 3. Asking: once, and asking again changes nothing.
select tests.act_as('fern@friends.test');
select tests.check((public.story_access('tf-share-goa-1') ->> 'can_ask')::boolean, 'Fern may ask');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'pending', 'Fern asks');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'pending', 'asking twice is the same request');
select tests.check(public.story_access('tf-share-goa-1') ->> 'status' = 'pending', 'Fern sees she is waiting');
select tests.check((public.story_access('tf-share-goa-1') ->> 'can_ask')::boolean = false, 'no second ask line');
select tests.check(public.story_access('tf-share-goa-1') ->> 'username' = 'tf_fern', 'the page can show her username');
select tests.check((select count(*) from public.trip_edit_requests) = 1, 'Fern sees only her own request');
-- She can't answer it herself, or see the owner's list.
select tests.expect_error(format('select public.decide_trip_edit(%L, %L, true)', tests.id('tf_trip'), tests.uid('fern@friends.test')), 'Only the owner');
select tests.expect_error(format('select public.trip_friends(%L)', tests.id('tf_trip')), 'Only the owner');
select tests.expect_error(format('insert into public.trip_edit_requests (trip_id, user_id) values (%L, %L)', tests.id('tf_trip'), auth.uid()));
select tests.expect_error(format('update public.trip_edit_requests set status = %L where trip_id = %L', 'pending', tests.id('tf_trip')));

-- 4. A blocked person can't ask; the owner and a crew member get their own answers.
select tests.act_as('bo@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'closed', 'blocked person cannot ask');
select tests.check((public.story_access('tf-share-goa-1') ->> 'can_ask')::boolean = false, 'no line for a blocked person');
select tests.act_as('odile@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'owner', 'owner is told they own it');
select tests.check(public.story_access('tf-share-goa-1') ->> 'status' = 'owner', 'owner status');

-- 5. Not now sticks, even after the owner turns the switch off and on.
select tests.act_as('sly@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'pending', 'Sly asks');
select tests.act_as('odile@friends.test');
select tests.check(json_array_length(public.trip_friends(tests.id('tf_trip')) -> 'requests') = 2, 'owner sees two requests');
select tests.check(public.decide_trip_edit(tests.id('tf_trip'), tests.uid('sly@friends.test'), false) = 'declined', 'owner says Not now');
select tests.check(public.decide_trip_edit(tests.id('tf_trip'), tests.uid('sly@friends.test'), true) = 'declined', 'a double tap cannot turn Not now into Allow');
select public.set_trip_friends_can_ask(tests.id('tf_trip'), false);
select public.set_trip_friends_can_ask(tests.id('tf_trip'), true);
select tests.act_as('sly@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'declined', 'Sly cannot ask again');
select tests.check(public.story_access('tf-share-goa-1') ->> 'status' = 'declined', 'Sly sees the answer');
select tests.check((public.story_access('tf-share-goa-1') ->> 'can_ask')::boolean = false, 'no line for Sly');
select tests.check((select count(*) from public.entries where trip_id = tests.id('tf_trip')) = 0, 'a visitor reads moments only through the page');

-- 6. Flooding: twenty waiting requests at most.
do $$
declare i int;
begin
  for i in 1..20 loop
    perform tests.act_as('crowd' || i || '@friends.test');
    perform public.request_trip_edit('tf-share-goa-1');
  end loop;
end $$;
select tests.act_as('odile@friends.test');
select tests.check(json_array_length(public.trip_friends(tests.id('tf_trip')) -> 'requests') = 20, 'twenty waiting at most');
select tests.act_as('sly2@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'full', 'the twenty-first is told it is full');
reset role;
delete from public.trip_edit_requests where user_id in (select id from tests.users where email like 'crowd%');

-- 7. Allow: Fern becomes an editor.
select tests.act_as('odile@friends.test');
select tests.check(public.decide_trip_edit(tests.id('tf_trip'), tests.uid('fern@friends.test'), true) = 'allowed', 'owner allows Fern');
select tests.check(public.decide_trip_edit(tests.id('tf_trip'), tests.uid('fern@friends.test'), true) = 'gone', 'a second Allow does nothing');
select tests.check(json_array_length(public.trip_friends(tests.id('tf_trip')) -> 'editors') = 1, 'Fern is listed as able to add');
select tests.act_as('fern@friends.test');
select tests.check(public.story_access('tf-share-goa-1') ->> 'status' = 'allowed', 'Fern is allowed');
select tests.check((public.story_access('tf-share-goa-1') ->> 'trip_id')::uuid = tests.id('tf_trip'), 'Fern gets the trip id to add to');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'allowed', 'asking again just says allowed');

-- 8. What Fern may read: moments and photos, nothing private.
select tests.check((select count(*) from public.entries where trip_id = tests.id('tf_trip')) = 1, 'Fern reads the moments');
select tests.check((select count(*) from public.trips where id = tests.id('tf_trip')) = 0, 'Fern cannot read the trip row (notes, budget)');
select tests.check((select count(*) from public.expenses where trip_id = tests.id('tf_trip')) = 0, 'Fern cannot read expenses');
select tests.check((select count(*) from public.itinerary_items where trip_id = tests.id('tf_trip')) = 0, 'Fern cannot read the plan');
select tests.check((select count(*) from public.trip_members where trip_id = tests.id('tf_trip')) = 1, 'Fern sees only herself in the trip');
select tests.check((select count(*) from public.trip_people(tests.id('tf_trip'))) = 0, 'Fern cannot list the people');
select tests.check((select count(*) from public.my_trip_shares()) = 0, 'an app signed in as Fern does not sync the trip');

-- 9. What Fern may change: her own moments and photos only.
select tests.remember('tf_fern_entry', gen_random_uuid());
insert into public.entries (id, trip_id, user_id, body) values (tests.id('tf_fern_entry'), tests.id('tf_trip'), auth.uid(), 'fern moment');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('tf_trip'), tests.id('tf_fern_entry'), auth.uid(), auth.uid() || '/' || tests.id('tf_trip') || '/a.jpg', 'image/jpeg');
select tests.expect_error(format('insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type) values (%L, %L, %L, %L, %L)',
  tests.id('tf_trip'), tests.id('tf_fern_entry'), auth.uid(), auth.uid() || '/v.mp4', 'video/mp4'), 'Only photos');
select tests.expect_error(format('insert into public.entries (trip_id, user_id, body) values (%L, %L, %L)',
  tests.id('tf_trip'), tests.uid('odile@friends.test'), 'pretending to be Odile'));
select tests.expect_error(format('insert into public.expenses (trip_id, user_id, amount) values (%L, %L, 5)', tests.id('tf_trip'), auth.uid()));
select tests.expect_error(format('insert into public.itinerary_items (trip_id, user_id, title) values (%L, %L, %L)', tests.id('tf_trip'), auth.uid(), 'x'));
select tests.expect_error(format('insert into public.packing_items (trip_id, user_id, label) values (%L, %L, %L)', tests.id('tf_trip'), auth.uid(), 'x'));
update public.entries set body = 'fern edited' where id = tests.id('tf_fern_entry');
update public.entries set body = 'vandalised' where id = tests.id('tf_owner_entry');
delete from public.entries where id = tests.id('tf_owner_entry');
update public.trips set title = 'hijacked' where id = tests.id('tf_trip');
select tests.expect_error(format('select public.set_trip_friends_can_ask(%L, false)', tests.id('tf_trip')), 'Only the owner');
select tests.expect_error(format('select public.add_trip_member(%L, %L, %L)', tests.id('tf_trip'), 'tf_sly', 'editor'), 'Only the owner');
reset role;
select tests.check((select body from public.entries where id = tests.id('tf_fern_entry')) = 'fern edited', 'Fern edits her own moment');
select tests.check((select body from public.entries where id = tests.id('tf_owner_entry')) = 'owner moment', 'Fern cannot change the owner''s moment');
select tests.check((select title from public.trips where id = tests.id('tf_trip')) = 'Goa', 'Fern cannot change the trip');

-- 10. The page shows whose moment it is; private things never reach it.
select tests.check((select count(*) from json_array_elements(public.get_trip_story('tf-share-goa-1') -> 'moments') m where m ->> 'by' = 'Fern') = 1, 'friend moment marked with first name');
select tests.check((select count(*) from json_array_elements(public.get_trip_story('tf-share-goa-1') -> 'moments') m where m ->> 'by' is null) = 1, 'owner moment unmarked');
select tests.check(public.get_trip_story('tf-share-goa-1')::text not like '%secret%' and public.get_trip_story('tf-share-goa-1')::text not like '%1450%', 'notes and money stay off the page');

-- 11. Limits: thirty moments an hour.
select tests.act_as('fern@friends.test');
insert into public.entries (trip_id, user_id, body) select tests.id('tf_trip'), auth.uid(), 'many ' || g from generate_series(1, 29) g;
select tests.expect_error(format('insert into public.entries (trip_id, user_id, body) values (%L, %L, %L)', tests.id('tf_trip'), auth.uid(), 'one too many'), 'a lot just now');
reset role;
delete from public.entries where body like 'many %';

-- 12. Switch off: no new asks, waiting requests stay answerable, Fern keeps adding.
select tests.act_as('ula@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'pending', 'Ula asks while on');
select tests.act_as('odile@friends.test');
select public.set_trip_friends_can_ask(tests.id('tf_trip'), false);
select tests.act_as('sly2@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'closed', 'no new asks while off');
select tests.act_as('fern@friends.test');
select tests.check(public.story_access('tf-share-goa-1') ->> 'status' = 'allowed', 'an allowed friend still gets in with the switch off');
insert into public.entries (trip_id, user_id, body) values (tests.id('tf_trip'), auth.uid(), 'still adding');
select tests.act_as('odile@friends.test');
select tests.check(json_array_length(public.trip_friends(tests.id('tf_trip')) -> 'requests') = 1, 'Ula''s request still waits');

-- 13. Adding by username answers a waiting request.
select public.add_trip_member(tests.id('tf_trip'), '@TF_Ula', 'editor');
select tests.check(json_array_length(public.trip_friends(tests.id('tf_trip')) -> 'requests') = 0, 'adding Ula clears her request');
select tests.check(json_array_length(public.trip_friends(tests.id('tf_trip')) -> 'editors') = 2, 'two can add');
select tests.expect_error(format('select public.add_trip_member(%L, %L, %L)', tests.id('tf_trip'), 'tf_bo', 'editor'), 'No traveller');
select tests.expect_error(format('select public.add_trip_member(%L, %L, %L)', tests.id('tf_trip'), 'tf_fern', 'owner'), 'Choose admin');

-- 14. Owner removes unwanted content and a friend; the removed friend can't add or ask again.
delete from public.entries where body = 'still adding';
select tests.check((select count(*) from public.entries where body = 'still adding') = 0, 'owner deletes a friend''s moment');
delete from public.trip_members where trip_id = tests.id('tf_trip') and user_id = tests.uid('ula@friends.test');
select public.set_trip_friends_can_ask(tests.id('tf_trip'), true);
select tests.act_as('ula@friends.test');
select tests.check(public.story_access('tf-share-goa-1') ->> 'status' = 'declined', 'removed friend is not let back in');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'declined', 'removed friend cannot ask again');
select tests.expect_error(format('insert into public.entries (trip_id, user_id, body) values (%L, %L, %L)', tests.id('tf_trip'), auth.uid(), 'after removal'));
select tests.check((select count(*) from public.entries where trip_id = tests.id('tf_trip')) = 0, 'removed friend reads nothing directly');

-- 15. Link turned off: the page and asking both close; Fern can't use the page.
select tests.act_as('odile@friends.test');
update public.trips set visibility = 'private' where id = tests.id('tf_trip');
select tests.act_as('fern@friends.test');
select tests.check(public.story_access('tf-share-goa-1') is null, 'link off: nothing to show');
select tests.act_as('sly2@friends.test');
select tests.check(public.request_trip_edit('tf-share-goa-1') = 'closed', 'link off: no asking');
reset role;
select tests.check(public.get_trip_story('tf-share-goa-1') is null, 'link off: page empty');

-- 16. Signed out: no access answers.
set role anon;
select tests.expect_error('select public.story_access(''tf-share-goa-1'')');
select tests.expect_error('select public.request_trip_edit(''tf-share-goa-1'')');
reset role;

-- 17. Trip deleted: requests and friends go with it, nothing left behind.
select tests.act_as('odile@friends.test');
delete from public.trips where id = tests.id('tf_trip');
reset role;
select tests.check((select count(*) from public.trip_edit_requests where trip_id = tests.id('tf_trip')) = 0, 'requests deleted with the trip');
select tests.check((select count(*) from public.trip_members where trip_id = tests.id('tf_trip')) = 0, 'friends deleted with the trip');
select tests.check((select count(*) from public.entries where trip_id = tests.id('tf_trip')) = 0, 'moments deleted with the trip');
\o
select 'trip friends: passed' as result;
