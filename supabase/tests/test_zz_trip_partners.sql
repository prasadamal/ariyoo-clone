\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
-- Trip Partners (20261229120000_trip_partners.sql): inviting by username, accepting and declining, what a
-- partner may read and change, the owner's controls, leaving, deleting, and the limits.
-- Cast: Odile owns the trip. Pia is invited and accepts. Dee declines and stops Odile inviting her again.
-- Bo has blocked Odile. Max is a crew member (view only). Zed is a stranger. Uses test_trips_shared.sql's helpers.
reset role;
\ir partners_on.sql
\ir crew_on.sql
insert into auth.users (email, raw_user_meta_data) values
  ('odile@partners.test', '{"display_name":"Odile Owner","username":"tp_odile"}'),
  ('pia@partners.test', '{"display_name":"Pia Partner","username":"tp_pia"}'),
  ('dee@partners.test', '{"display_name":"Dee","username":"tp_dee"}'),
  ('bo@partners.test', '{"display_name":"Bo","username":"tp_bo"}'),
  ('max@partners.test', '{"display_name":"Max","username":"tp_max"}'),
  ('zed@partners.test', '{"display_name":"Zed","username":"tp_zed"}');
insert into tests.users select email, id from auth.users where email like '%@partners.test';
insert into auth.users (email, raw_user_meta_data)
  select 'many' || g || '@partners.test', json_build_object('username', 'tp_many' || g)::jsonb from generate_series(1, 25) g;
insert into tests.users select email, id from auth.users where email like 'many%@partners.test';
insert into public.blocks (blocker_id, blocked_id) values (tests.uid('bo@partners.test'), tests.uid('odile@partners.test'));

-- Odile's trip, with a moment, an expense, a plan item, notes and a budget.
select tests.act_as('odile@partners.test');
select tests.remember('tp_trip', gen_random_uuid());
select tests.remember('tp_owner_entry', gen_random_uuid());
insert into public.trips (id, user_id, title, notes, budget_total)
  values (tests.id('tp_trip'), auth.uid(), 'Goa with friends', 'Wi-Fi: secret', 25000);
insert into public.entries (id, trip_id, user_id, body) values (tests.id('tp_owner_entry'), tests.id('tp_trip'), auth.uid(), 'owner moment');
insert into public.expenses (trip_id, user_id, amount) values (tests.id('tp_trip'), auth.uid(), 1450);
insert into public.itinerary_items (trip_id, user_id, title) values (tests.id('tp_trip'), auth.uid(), 'Dudhsagar');
-- Max is old-style crew (crew is switched on for tests in test_trips_shared.sql).
select public.add_trip_member(tests.id('tp_trip'), 'tp_max', 'member');

-- 1. Previews give one plain answer each, and invite nothing.
select tests.check((select status from public.preview_trip_partner(tests.id('tp_trip'), '@TP_Pia ')) = 'ok', 'preview finds @TP_Pia');
select tests.check((select display_name from public.preview_trip_partner(tests.id('tp_trip'), 'tp_pia')) = 'Pia Partner', 'preview shows the name');
select tests.check((select status from public.preview_trip_partner(tests.id('tp_trip'), 'tp_piaa')) = 'none', 'typo is none');
select tests.check((select status from public.preview_trip_partner(tests.id('tp_trip'), 'tp_bo')) = 'none', 'someone who blocked you looks unknown');
select tests.check((select status from public.preview_trip_partner(tests.id('tp_trip'), 'tp_odile')) = 'self', 'own username');
select tests.check((select status from public.preview_trip_partner(tests.id('tp_trip'), 'tp_max')) = 'already', 'already in the trip');
reset role;
select tests.check((select count(*) from public.trip_partner_invites) = 0, 'a preview invites nobody');

-- 2. Only the owner invites (not crew, not a stranger), and never to the everyday journal.
select tests.act_as('max@partners.test');
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_pia')) = 'not_owner', 'crew member cannot invite');
select tests.act_as('zed@partners.test');
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_pia')) = 'not_owner', 'stranger cannot invite');
select tests.expect_error(format($$insert into public.trip_partner_invites (trip_id, user_id) values (%L, %L)$$, tests.id('tp_trip'), auth.uid()), 'permission denied');
select tests.expect_error(format($$insert into public.trip_members (trip_id, user_id, role) values (%L, %L, 'partner')$$, tests.id('tp_trip'), auth.uid()), 'permission denied');
select tests.act_as('odile@partners.test');
select tests.remember('tp_everyday', gen_random_uuid());
insert into public.trips (id, user_id, title, trip_type) values (tests.id('tp_everyday'), auth.uid(), 'Everyday journal', 'everyday');
select tests.check((select status from public.invite_trip_partner(tests.id('tp_everyday'), 'tp_pia')) = 'private', 'everyday journal stays private');

-- 3. Inviting: sent once, waits for an answer, and adds nobody by itself.
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_pia')) = 'ok', 'Odile invites Pia');
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_pia')) = 'invited', 'second invite says already invited');
select tests.check((select count(*) from public.trip_partner_invites_for(tests.id('tp_trip'))) = 1, 'owner sees one waiting invite');
select tests.check(public.trip_role(tests.id('tp_trip')) = 'owner', 'owner role');
select tests.act_as('pia@partners.test');
select tests.check(public.trip_role(tests.id('tp_trip')) is null, 'an invite gives no access before accepting');
select tests.check((select count(*) from public.entries where trip_id = tests.id('tp_trip')) = 0, 'invitee reads no moments yet');
select tests.check((select title from public.my_partner_invites()) = 'Goa with friends', 'Pia sees the invite with the trip name');
select tests.check((select owner_name from public.my_partner_invites()) = 'Odile Owner', 'and who sent it');
select tests.check((select count(*) from public.trip_partner_invites_for(tests.id('tp_trip'))) = 0, 'invitee cannot read the owner list');
select tests.expect_error(format('select public.cancel_trip_partner_invite(%L, %L)', tests.id('tp_trip'), auth.uid()), 'Only the trip');

-- 4. Accepting makes Pia a partner.
select tests.check(public.answer_trip_partner_invite(tests.id('tp_trip'), true) = 'accepted', 'Pia accepts');
select tests.check(public.answer_trip_partner_invite(tests.id('tp_trip'), true) = 'gone', 'accepting twice finds nothing');
select tests.check(public.trip_role(tests.id('tp_trip')) = 'partner', 'Pia is a partner');
select tests.check((select count(*) from public.my_partner_invites()) = 0, 'the invite is gone');

-- 5. What Pia reads: moments and who is in the trip; never notes, budget, money, plan or packing.
select tests.check((select count(*) from public.entries where trip_id = tests.id('tp_trip')) = 1, 'partner reads moments');
select tests.check((select count(*) from public.trips where id = tests.id('tp_trip')) = 0, 'partner cannot read the trip row (notes, budget)');
select tests.check((select count(*) from public.expenses where trip_id = tests.id('tp_trip')) = 0, 'partner reads no expenses');
select tests.check((select count(*) from public.itinerary_items where trip_id = tests.id('tp_trip')) = 0, 'partner reads no plan');
select tests.check((select count(*) from public.trip_people(tests.id('tp_trip'))) = 3, 'partner sees who is in the trip');
select tests.check((select title from public.partner_trip_cards()) = 'Goa with friends', 'partner gets the trip card');
select tests.check((select can_add from public.partner_trip_cards()), 'partner can add');
select tests.check(to_jsonb((select x from public.partner_trip_cards() x)) ? 'notes' = false, 'the card has no notes');
select tests.check(to_jsonb((select x from public.partner_trip_cards() x)) ? 'budget_total' = false, 'the card has no budget');
select tests.check((select role from public.my_trip_shares() where trip_id = tests.id('tp_trip')) = 'partner', 'shares list the partner role');

-- 6. What Pia changes: adds her own moments and photos; changes only her own; nothing else.
select tests.remember('tp_pia_entry', gen_random_uuid());
insert into public.entries (id, trip_id, user_id, body) values (tests.id('tp_pia_entry'), tests.id('tp_trip'), auth.uid(), 'bebinca in Panjim');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('tp_trip'), tests.id('tp_pia_entry'), auth.uid(), auth.uid() || '/a.jpg', 'image/jpeg');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('tp_trip'), tests.id('tp_pia_entry'), auth.uid(), auth.uid() || '/v.m4a', 'audio/m4a');
select tests.expect_error(format($$insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type) values (%L, %L, %L, %L, 'video/mp4')$$,
  tests.id('tp_trip'), tests.id('tp_pia_entry'), auth.uid(), auth.uid() || '/c.mp4'), 'photos and voice notes only');
update public.entries set body = 'best bebinca in Panjim' where id = tests.id('tp_pia_entry');
select tests.check((select body from public.entries where id = tests.id('tp_pia_entry')) = 'best bebinca in Panjim', 'partner edits own moment');
update public.entries set body = 'hacked' where id = tests.id('tp_owner_entry');
delete from public.entries where id = tests.id('tp_owner_entry');
reset role;
select tests.check((select body from public.entries where id = tests.id('tp_owner_entry')) = 'owner moment', 'partner cannot change or delete the owner''s moment');
select tests.act_as('pia@partners.test');
select tests.expect_error(format($$insert into public.entries (trip_id, user_id, body) values (%L, %L, 'x')$$, tests.id('tp_trip'), tests.uid('odile@partners.test')), 'row-level security');
select tests.expect_error(format($$insert into public.expenses (trip_id, user_id, amount) values (%L, %L, 10)$$, tests.id('tp_trip'), auth.uid()), 'row-level security');
select tests.expect_error(format($$insert into public.itinerary_items (trip_id, user_id, title) values (%L, %L, 'x')$$, tests.id('tp_trip'), auth.uid()), 'row-level security');
select tests.expect_error(format($$insert into public.packing_items (trip_id, user_id, label) values (%L, %L, 'x')$$, tests.id('tp_trip'), auth.uid()));
update public.trips set title = 'Mine now', notes = 'x' where id = tests.id('tp_trip');
reset role;
select tests.check((select title from public.trips where id = tests.id('tp_trip')) = 'Goa with friends', 'partner cannot change the trip');
select tests.act_as('pia@partners.test');
select tests.expect_error(format('select public.set_trip_partners_paused(%L, true)', tests.id('tp_trip')), 'Only the trip');
select tests.expect_error(format('select public.remove_trip_partner(%L, %L)', tests.id('tp_trip'), tests.uid('max@partners.test')), 'Only the trip');
select tests.expect_error(format('select public.take_out_partner_moment(%L)', tests.id('tp_owner_entry')), 'Only the trip');
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_zed')) = 'not_owner', 'partner cannot invite');

-- 7. Pausing stops adding, without removing anyone.
select tests.act_as('odile@partners.test');
select public.set_trip_partners_paused(tests.id('tp_trip'), true);
select tests.act_as('pia@partners.test');
select tests.check((select can_add from public.partner_trip_cards()) = false, 'card says adding is paused');
select tests.expect_error(format($$insert into public.entries (trip_id, user_id, body) values (%L, %L, 'x')$$, tests.id('tp_trip'), auth.uid()), 'row-level security');
select tests.check(public.trip_role(tests.id('tp_trip')) = 'partner', 'still a partner while paused');
select tests.act_as('odile@partners.test');
select public.set_trip_partners_paused(tests.id('tp_trip'), false);

-- 8. A completed trip stays open to partners for 7 days.
update public.trips set status = 'completed' where id = tests.id('tp_trip');
select tests.act_as('pia@partners.test');
select tests.check((select can_add from public.partner_trip_cards()), 'can add just after completion');
reset role;
update public.trips set completed_at = now() - interval '8 days' where id = tests.id('tp_trip');
select tests.check((select completed_at from public.trips where id = tests.id('tp_trip')) < now() - interval '7 days', 'completed 8 days ago');
select tests.act_as('pia@partners.test');
select tests.check((select can_add from public.partner_trip_cards()) = false, 'closed 7 days after completion');
select tests.expect_error(format($$insert into public.entries (trip_id, user_id, body) values (%L, %L, 'late')$$, tests.id('tp_trip'), auth.uid()), 'row-level security');
select tests.act_as('odile@partners.test');
update public.trips set status = 'active' where id = tests.id('tp_trip');
reset role;
select tests.check((select completed_at from public.trips where id = tests.id('tp_trip')) is null, 'reopening clears completed_at');

-- 9. The owner takes one of Pia's moments out: it moves to Pia's own journal, with its photo.
select tests.act_as('odile@partners.test');
select tests.expect_error(format('select public.take_out_partner_moment(%L)', tests.id('tp_owner_entry')), 'Only a Trip Partner');
select public.take_out_partner_moment(tests.id('tp_pia_entry'));
reset role;
select tests.check((select t.user_id = tests.uid('pia@partners.test') and t.trip_type = 'everyday'
                    from public.entries e join public.trips t on t.id = e.trip_id where e.id = tests.id('tp_pia_entry')), 'moment is in Pia''s journal');
select tests.check((select count(*) from public.entry_media m where m.entry_id = tests.id('tp_pia_entry')
                    and m.trip_id = (select trip_id from public.entries where id = tests.id('tp_pia_entry'))) = 2, 'its photo and voice note moved with it');
select tests.act_as('odile@partners.test');
select tests.check((select count(*) from public.entries where id = tests.id('tp_pia_entry')) = 0, 'the owner no longer sees it');

-- 10. Removing Pia: her moments stay by default, or move to her journal.
select tests.act_as('pia@partners.test');
select tests.remember('tp_pia_entry2', gen_random_uuid());
insert into public.entries (id, trip_id, user_id, body) values (tests.id('tp_pia_entry2'), tests.id('tp_trip'), auth.uid(), 'fish thali');
select tests.act_as('odile@partners.test');
select tests.check(public.remove_trip_partner(tests.id('tp_trip'), tests.uid('pia@partners.test'), false) = 1, 'one moment moved out');
select tests.act_as('pia@partners.test');
select tests.check(public.trip_role(tests.id('tp_trip')) is null, 'Pia is out');
select tests.check((select count(*) from public.entries e join public.trips t on t.id = e.trip_id
                    where t.user_id = auth.uid() and t.trip_type = 'everyday') = 2, 'both of Pia''s moments are in her journal');
select tests.check((select count(*) from public.trips where user_id = auth.uid() and trip_type = 'everyday') = 1, 'one journal, made once');
select tests.act_as('odile@partners.test');
select tests.expect_error(format('select public.remove_trip_partner(%L, %L)', tests.id('tp_trip'), tests.uid('pia@partners.test')), 'isn''t a Trip Partner');
-- Invited again, accepted again; this time removed keeping the moments in the trip.
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_pia')) = 'ok', 'invite Pia again');
select tests.act_as('pia@partners.test');
select public.answer_trip_partner_invite(tests.id('tp_trip'), true);
insert into public.entries (trip_id, user_id, body) values (tests.id('tp_trip'), auth.uid(), 'kept in the trip');
select tests.act_as('odile@partners.test');
select tests.check(public.remove_trip_partner(tests.id('tp_trip'), tests.uid('pia@partners.test')) = 0, 'removed, moments kept');
select tests.check((select count(*) from public.entries where trip_id = tests.id('tp_trip') and body = 'kept in the trip') = 1, 'kept moment stays with the owner');

-- 11. Declining is quiet; "don't let them invite me again" makes the username look unknown.
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_dee')) = 'ok', 'invite Dee');
select public.cancel_trip_partner_invite(tests.id('tp_trip'), tests.uid('dee@partners.test'));
select tests.check((select count(*) from public.trip_partner_invites_for(tests.id('tp_trip'))) = 0, 'cancelled invite is gone');
select tests.act_as('dee@partners.test');
select tests.check((select count(*) from public.my_partner_invites()) = 0, 'Dee no longer sees it');
select tests.act_as('odile@partners.test');
select public.invite_trip_partner(tests.id('tp_trip'), 'tp_dee');
select tests.act_as('dee@partners.test');
select tests.check(public.answer_trip_partner_invite(tests.id('tp_trip'), false) = 'declined', 'Dee declines');
select tests.check(public.trip_role(tests.id('tp_trip')) is null, 'declining gives no access');
select tests.act_as('odile@partners.test');
select tests.check((select count(*) from public.trip_partner_invites_for(tests.id('tp_trip'))) = 0, 'owner sees the invite go away');
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_dee')) = 'later', 'no new invite for 7 days');
reset role;
update public.trip_partner_invites set decided_at = now() - interval '8 days' where user_id = tests.uid('dee@partners.test');
select tests.act_as('odile@partners.test');
select tests.check((select status from public.invite_trip_partner(tests.id('tp_trip'), 'tp_dee')) = 'ok', 'can invite again after 7 days');
select tests.act_as('dee@partners.test');
select tests.check(public.answer_trip_partner_invite(tests.id('tp_trip'), false, true) = 'declined', 'Dee declines for good');
select tests.check((select count(*) from public.partner_invite_blocks) = 1, 'Dee sees her own setting');
select tests.act_as('odile@partners.test');
select tests.check((select count(*) from public.partner_invite_blocks) = 0, 'Odile cannot see it');
reset role;
update public.trip_partner_invites set decided_at = now() - interval '30 days' where user_id = tests.uid('dee@partners.test');
select tests.act_as('odile@partners.test');
select tests.check((select status from public.preview_trip_partner(tests.id('tp_trip'), 'tp_dee')) = 'none', 'Dee now looks unknown to Odile');

-- 12. Invites end after 14 days.
select public.invite_trip_partner(tests.id('tp_trip'), 'tp_zed');
reset role;
update public.trip_partner_invites set created_at = now() - interval '15 days' where user_id = tests.uid('zed@partners.test');
select tests.act_as('zed@partners.test');
select tests.check((select count(*) from public.my_partner_invites()) = 0, 'an old invite is not shown');
select tests.check(public.answer_trip_partner_invite(tests.id('tp_trip'), true) = 'gone', 'and cannot be accepted');
select tests.check(public.trip_role(tests.id('tp_trip')) is null, 'Zed has no access');
reset role;
delete from public.trip_partner_invites where user_id = tests.uid('zed@partners.test');

-- 13. At most 10 partners (waiting invites count), and 20 invites a day.
select tests.act_as('odile@partners.test');
select tests.remember('tp_big', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('tp_big'), auth.uid(), 'Big group');
select count(*) from (select public.invite_trip_partner(tests.id('tp_big'), 'tp_many' || g) from generate_series(1, 10) g) x;
select tests.check((select status from public.invite_trip_partner(tests.id('tp_big'), 'tp_many11')) = 'full', 'the eleventh is full');
reset role;
-- Earlier today: Pia twice, Dee three times, ten on the big trip. Cancelling one doesn't free a place.
select tests.remember('tp_big2', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('tp_big2'), tests.uid('odile@partners.test'), 'Second group');
select tests.act_as('odile@partners.test');
select count(*) from (select public.invite_trip_partner(tests.id('tp_big2'), 'tp_many' || g) from generate_series(11, 25) g) x;
reset role;
select tests.check((select count(*) from public.trip_partner_invite_log where invited_by = tests.uid('odile@partners.test')) = 20, 'exactly 20 invites sent today');
select tests.act_as('odile@partners.test');
select public.cancel_trip_partner_invite(tests.id('tp_big2'), tests.uid('many20@partners.test'));
select tests.check((select status from public.preview_trip_partner(tests.id('tp_big2'), 'tp_zed')) = 'busy', 'then busy until tomorrow');

-- 14. Limits for a partner: 30 moments an hour.
reset role;
insert into public.trip_members (trip_id, user_id, role) values (tests.id('tp_big'), tests.uid('zed@partners.test'), 'partner');
select tests.act_as('zed@partners.test');
insert into public.entries (trip_id, user_id, body) select tests.id('tp_big'), auth.uid(), 'm' || g from generate_series(1, 30) g;
select tests.expect_error(format($$insert into public.entries (trip_id, user_id, body) values (%L, %L, 'one too many')$$, tests.id('tp_big'), auth.uid()), 'a lot just now');

-- 15. Leaving: keep the moments in the trip, or delete them (and get the photo files to remove).
select tests.act_as('pia@partners.test');
reset role;
insert into public.trip_members (trip_id, user_id, role) values (tests.id('tp_trip'), tests.uid('pia@partners.test'), 'partner');
select tests.act_as('pia@partners.test');
select tests.remember('tp_pia_entry3', gen_random_uuid());
insert into public.entries (id, trip_id, user_id, body) values (tests.id('tp_pia_entry3'), tests.id('tp_trip'), auth.uid(), 'leaving soon');
insert into public.entry_media (trip_id, entry_id, user_id, storage_path, mime_type)
  values (tests.id('tp_trip'), tests.id('tp_pia_entry3'), auth.uid(), auth.uid() || '/b.jpg', 'image/jpeg');
select tests.check((select count(*) from public.leave_trip_partner(tests.id('tp_trip'), true)) = 1, 'leaving with delete returns the photo file');
select tests.check(public.trip_role(tests.id('tp_trip')) is null, 'Pia left');
reset role;
select tests.check((select count(*) from public.entries where id = tests.id('tp_pia_entry3')) = 0, 'her moment is deleted');
select tests.check((select count(*) from public.entries where trip_id = tests.id('tp_trip') and body = 'kept in the trip') = 0, 'every moment she wrote in the trip is deleted');
select tests.act_as('max@partners.test');
select tests.expect_error(format('select public.leave_trip_partner(%L)', tests.id('tp_trip')), 'not a Trip Partner');

-- 16. Deleting the trip: partners' moments move to their own journals.
reset role;
insert into public.trip_members (trip_id, user_id, role) values (tests.id('tp_trip'), tests.uid('pia@partners.test'), 'partner');
select tests.act_as('pia@partners.test');
select tests.remember('tp_pia_entry4', gen_random_uuid());
insert into public.entries (id, trip_id, user_id, body) values (tests.id('tp_pia_entry4'), tests.id('tp_trip'), auth.uid(), 'saved by the journal');
select tests.act_as('odile@partners.test');
delete from public.trips where id = tests.id('tp_trip');
reset role;
select tests.check((select count(*) from public.trips where id = tests.id('tp_trip')) = 0, 'trip deleted');
select tests.check((select t.user_id from public.entries e join public.trips t on t.id = e.trip_id where e.id = tests.id('tp_pia_entry4'))
                   = tests.uid('pia@partners.test'), 'partner moment moved to her journal');
select tests.check((select count(*) from public.entries where trip_id in (select id from public.trips where user_id = tests.uid('odile@partners.test'))
                    and body = 'owner moment') = 0, 'the owner''s own moments went with the trip');

-- 17. Off until launch: without the grant, the app can't call the functions.
\ir ../migrations/20261229120000_trip_partners.sql
select tests.act_as('odile@partners.test');
select tests.expect_error(format($$select * from public.invite_trip_partner(%L, 'tp_pia')$$, tests.id('tp_big')), 'permission denied');
reset role;
\ir partners_on.sql

\o
select 'trip partners tests passed' as result;
