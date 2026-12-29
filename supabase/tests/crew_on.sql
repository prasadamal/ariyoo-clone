-- Crew (shared journeys) is off on the server until it launches (security round 2).
-- Tests of crew switch it back on in their own test database first.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in (
             'add_trip_member', 'find_traveller', 'create_trip_invite', 'preview_trip_invite', 'accept_trip_invite')
  loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
