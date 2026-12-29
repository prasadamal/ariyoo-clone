-- Trip Partners launches (Dec 29, 2026, on the owner's yes): the app may call its functions.
-- Same grants as supabase/tests/partners_on.sql. Crew (add_trip_member and invite links) stays off.
-- Safe to re-run.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in (
             'preview_trip_partner', 'invite_trip_partner', 'trip_partner_invites_for',
             'cancel_trip_partner_invite', 'my_partner_invites', 'answer_trip_partner_invite',
             'partner_trip_cards', 'leave_trip_partner', 'remove_trip_partner',
             'take_out_partner_moment', 'set_trip_partners_paused')
  loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
