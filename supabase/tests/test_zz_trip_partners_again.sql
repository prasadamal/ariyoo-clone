\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
-- Trip Partners, what the app really sends (20261229140000_trip_partners_corrections.sql): every save is an
-- upsert, also of a moment that is in the cloud already. Edits while adding is paused, a full moment sent
-- again, a moment that was taken out, people who are no longer partners, and deleting accounts.
-- Cast: Olga owns the trip. Pat is a partner. Quin was a partner, removed with the moments kept.
reset role;
-- test_zz_trip_partners.sql ends by applying its own migration again; the corrections come after it.
\ir ../migrations/20261229140000_trip_partners_corrections.sql
\ir partners_on.sql
insert into auth.users (email, raw_user_meta_data) values
  ('olga@again.test', '{"display_name":"Olga","username":"ag_olga"}'),
  ('pat@again.test', '{"display_name":"Pat","username":"ag_pat"}'),
  ('quin@again.test', '{"display_name":"Quin","username":"ag_quin"}');
insert into tests.users select email, id from auth.users where email like '%@again.test';

-- As the app's backup does it: insert, or update every field when the row is there.
create or replace function tests.send_moment(p_id uuid, p_trip uuid, p_body text) returns void language sql as $$
  insert into public.entries (id, trip_id, user_id, body, updated_at) values (p_id, p_trip, auth.uid(), p_body, now())
  on conflict (id) do update set trip_id = excluded.trip_id, user_id = excluded.user_id, body = excluded.body, updated_at = excluded.updated_at
$$;
create or replace function tests.send_file(p_id uuid, p_trip uuid, p_entry uuid, p_name text, p_mime text) returns void language sql as $$
  insert into public.entry_media (id, trip_id, entry_id, user_id, storage_path, mime_type, updated_at)
  values (p_id, p_trip, p_entry, auth.uid(), auth.uid() || '/' || p_name, p_mime, now())
  on conflict (id) do update set trip_id = excluded.trip_id, entry_id = excluded.entry_id, user_id = excluded.user_id,
    storage_path = excluded.storage_path, mime_type = excluded.mime_type, updated_at = excluded.updated_at
$$;
grant execute on all functions in schema tests to authenticated;

select tests.act_as('olga@again.test');
select tests.remember('ag_trip', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('ag_trip'), auth.uid(), 'Hampi');
select tests.remember('ag_owner', gen_random_uuid());
select tests.send_moment(tests.id('ag_owner'), tests.id('ag_trip'), 'by Olga');
select public.invite_trip_partner(tests.id('ag_trip'), 'ag_pat');
select public.invite_trip_partner(tests.id('ag_trip'), 'ag_quin');
select tests.act_as('quin@again.test');
select public.answer_trip_partner_invite(tests.id('ag_trip'), true);
select tests.remember('ag_quin1', gen_random_uuid());
select tests.send_moment(tests.id('ag_quin1'), tests.id('ag_trip'), 'by Quin');
select tests.act_as('pat@again.test');
select public.answer_trip_partner_invite(tests.id('ag_trip'), true);
select tests.remember('ag_pat1', gen_random_uuid());
select tests.remember('ag_new', gen_random_uuid());
select tests.send_moment(tests.id('ag_pat1'), tests.id('ag_trip'), 'by Pat');

-- 1. Ten photos and two voice notes in one moment; and the tenth photo sent again after a lost reply.
select tests.remember('ag_f' || g, gen_random_uuid()) from generate_series(1, 13) g;
select tests.send_file(tests.id('ag_f' || g), tests.id('ag_trip'), tests.id('ag_pat1'), g || '.jpg', 'image/jpeg') from generate_series(1, 10) g;
select tests.expect_error(format($$select tests.send_file(%L, %L, %L, '13.jpg', 'image/jpeg')$$, tests.id('ag_f13'), tests.id('ag_trip'), tests.id('ag_pat1')), 'up to 10 photos');
select tests.send_file(tests.id('ag_f11'), tests.id('ag_trip'), tests.id('ag_pat1'), '11.m4a', 'audio/m4a');
select tests.send_file(tests.id('ag_f12'), tests.id('ag_trip'), tests.id('ag_pat1'), '12.m4a', 'audio/m4a');
select tests.send_file(tests.id('ag_f10'), tests.id('ag_trip'), tests.id('ag_pat1'), '10.jpg', 'image/jpeg');

select tests.remember('ag_f' || g, gen_random_uuid()) from generate_series(14, 17) g;
select tests.send_file(tests.id('ag_f' || g), tests.id('ag_trip'), tests.id('ag_pat1'), g || '.m4a', 'audio/m4a') from generate_series(14, 16) g;
select tests.expect_error(format($$select tests.send_file(%L, %L, %L, '17.m4a', 'audio/m4a')$$, tests.id('ag_f17'), tests.id('ag_trip'), tests.id('ag_pat1')), 'up to 5 voice notes');
-- Not into someone else's moment.
select tests.expect_error(format($$select tests.send_file(%L, %L, %L, 'x.jpg', 'image/jpeg')$$, tests.id('ag_f17'), tests.id('ag_trip'), tests.id('ag_owner')), 'their own moments only');

-- 2. Adding is paused: Pat's own words can still be corrected, a new moment or photo waits.
select tests.act_as('olga@again.test');
select public.set_trip_partners_paused(tests.id('ag_trip'), true);
select tests.act_as('pat@again.test');
select tests.send_moment(tests.id('ag_pat1'), tests.id('ag_trip'), 'by Pat, corrected');
select tests.send_file(tests.id('ag_f1'), tests.id('ag_trip'), tests.id('ag_pat1'), '1.jpg', 'image/jpeg');
select tests.expect_error(format($$select tests.send_moment(%L, %L, 'new')$$, tests.id('ag_new'), tests.id('ag_trip')), 'row-level security');
-- The last photo of a moment that went up before the pause still arrives, but no new one days later.
delete from public.entry_media where id in (tests.id('ag_f9'), tests.id('ag_f10'));
select tests.send_file(tests.id('ag_f9'), tests.id('ag_trip'), tests.id('ag_pat1'), '9.jpg', 'image/jpeg');
reset role;
update public.entries set created_at = now() - interval '3 days' where id = tests.id('ag_pat1');
select tests.act_as('pat@again.test');
select tests.expect_error(format($$select tests.send_file(%L, %L, %L, '10.jpg', 'image/jpeg')$$, tests.id('ag_f10'), tests.id('ag_trip'), tests.id('ag_pat1')), 'row-level security');
-- Nor by moving a moment in from her own journal.
select tests.remember('ag_own', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('ag_own'), auth.uid(), 'Pat''s own trip');
select tests.remember('ag_private', gen_random_uuid());
select tests.send_moment(tests.id('ag_private'), tests.id('ag_own'), 'Pat''s own');
do $$ begin
  update public.entries set trip_id = tests.id('ag_trip') where id = tests.id('ag_private');
exception when others then null; end $$;
reset role;
select tests.check((select trip_id from public.entries where id = tests.id('ag_private')) = tests.id('ag_own'), 'a paused trip takes no moment moved in either');
select tests.check((select body from public.entries where id = tests.id('ag_pat1')) = 'by Pat, corrected', 'the correction arrived');
select tests.act_as('olga@again.test');
select public.set_trip_partners_paused(tests.id('ag_trip'), false);

-- 3. A partner with the most moments one can have still corrects them.
reset role;
alter table public.entries disable trigger entries_partner_limits;
insert into public.entries (trip_id, user_id, body, created_at) select tests.id('ag_trip'), tests.uid('pat@again.test'), 'old', now() - interval '3 hours' from generate_series(1, 299);
alter table public.entries enable trigger entries_partner_limits;
select tests.act_as('pat@again.test');
select tests.send_moment(tests.id('ag_pat1'), tests.id('ag_trip'), 'by Pat, again');
select tests.expect_error(format($$select tests.send_moment(%L, %L, 'x')$$, tests.id('ag_new'), tests.id('ag_trip')), 'the most moments');
reset role;
delete from public.entries where trip_id = tests.id('ag_trip') and body = 'old';

-- 4. The owner never changes or deletes a partner's moment or photos: only taking it out.
select tests.act_as('olga@again.test');
do $$ begin
  update public.entries set body = 'changed by Olga' where id = tests.id('ag_pat1');
  delete from public.entry_media where id = tests.id('ag_f1');
  delete from public.entries where id = tests.id('ag_pat1');
end $$;
reset role;
select tests.check((select body from public.entries where id = tests.id('ag_pat1')) = 'by Pat, again', 'the owner cannot change or delete a partner''s moment');
select tests.check(exists (select 1 from public.entry_media where id = tests.id('ag_f1')), 'nor its photos');
select tests.act_as('olga@again.test');
select tests.send_moment(tests.id('ag_owner'), tests.id('ag_trip'), 'by Olga, corrected');
reset role;
select tests.check((select body from public.entries where id = tests.id('ag_owner')) = 'by Olga, corrected', 'the owner changes her own');

-- 5. Taken out while Pat was correcting it without signal: the correction is kept, in Pat's own journal.
select tests.act_as('olga@again.test');
select public.take_out_partner_moment(tests.id('ag_pat1'));
select tests.act_as('pat@again.test');
select tests.send_moment(tests.id('ag_pat1'), tests.id('ag_trip'), 'corrected on the train');
select tests.send_file(tests.id('ag_f2'), tests.id('ag_trip'), tests.id('ag_pat1'), '2.jpg', 'image/jpeg');
reset role;
select tests.check((select t.trip_type from public.entries e join public.trips t on t.id = e.trip_id where e.id = tests.id('ag_pat1')) = 'everyday', 'a moment taken out stays out');
select tests.check((select body from public.entries where id = tests.id('ag_pat1')) = 'corrected on the train', 'with the latest words');
select tests.check((select count(*) from public.entry_media m join public.entries e on e.id = m.entry_id where m.entry_id = tests.id('ag_pat1') and m.trip_id <> e.trip_id) = 0, 'and its photos with it');

-- 6. Quin was removed with the moments kept: still Quin's words. The owner can take them out, and deleting the
--    trip gives them back.
select tests.act_as('olga@again.test');
select public.remove_trip_partner(tests.id('ag_trip'), tests.uid('quin@again.test'), true);
do $$ begin
  update public.entries set body = 'changed by Olga' where id = tests.id('ag_quin1');
  delete from public.entries where id = tests.id('ag_quin1');
end $$;
reset role;
select tests.check((select body from public.entries where id = tests.id('ag_quin1')) = 'by Quin', 'a former partner''s moment stays theirs');
insert into public.entries (id, trip_id, user_id, body) values (tests.remember('ag_quin2', gen_random_uuid()), tests.id('ag_trip'), tests.uid('quin@again.test'), 'by Quin too');
-- Nobody but Olga is in the trip now. Quin's moments are still fetched, and she counts as alone in it.
select tests.act_as('olga@again.test');
select public.remove_trip_partner(tests.id('ag_trip'), user_id, true) from public.trip_people(tests.id('ag_trip')) where role = 'partner';
select tests.check((select count(*) from public.my_trip_shares() where trip_id = tests.id('ag_trip')) = 0, 'nobody left: no longer shared');
select tests.check((select count(*) from public.my_trips_with_left_moments() as t where t = tests.id('ag_trip')) = 1, 'the moments of people who left are still fetched');
select tests.check((select count(*) from public.entries where trip_id = tests.id('ag_trip') and user_id = tests.uid('quin@again.test')) = 2, 'and Olga may read them');
select public.take_out_partner_moment(tests.id('ag_quin2'));
delete from public.trips where id = tests.id('ag_trip');
reset role;
select tests.check((select count(*) from public.entries e join public.trips t on t.id = e.trip_id
                    where e.id in (tests.id('ag_quin1'), tests.id('ag_quin2')) and t.user_id = tests.uid('quin@again.test') and t.trip_type = 'everyday') = 2,
                   'both of Quin''s moments are in Quin''s journal');

-- 7. The owner deletes the account: a partner's moments go to the partner's journal. A partner deletes theirs:
--    their moments leave the trip with them.
select tests.act_as('olga@again.test');
select tests.remember('ag_trip2', gen_random_uuid());
insert into public.trips (id, user_id, title) values (tests.id('ag_trip2'), auth.uid(), 'Badami');
select public.invite_trip_partner(tests.id('ag_trip2'), 'ag_pat');
select tests.act_as('pat@again.test');
select public.answer_trip_partner_invite(tests.id('ag_trip2'), true);
select tests.remember('ag_pat2', gen_random_uuid());
select tests.send_moment(tests.id('ag_pat2'), tests.id('ag_trip2'), 'caves');
select tests.act_as('olga@again.test');
select public.delete_my_account();
reset role;
select tests.check((select t.user_id from public.entries e join public.trips t on t.id = e.trip_id where e.id = tests.id('ag_pat2')) = tests.uid('pat@again.test'), 'the owner''s account is gone, the partner''s moment is not');
select tests.act_as('pat@again.test');
select public.delete_my_account();
reset role;
select tests.check((select count(*) from public.entries where user_id = tests.uid('pat@again.test')) = 0, 'a deleted partner leaves nothing behind');

\o
select 'trip partners corrections passed' as result;
