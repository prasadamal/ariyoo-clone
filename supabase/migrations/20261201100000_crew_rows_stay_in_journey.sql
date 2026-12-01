-- Crew rows stay in their journey.
set client_min_messages = warning;
--
-- An admin of a shared journey could change a moment's, expense's, plan item's or photo's trip_id
-- to one of their own journeys (the update rule checks the admin's role on both journeys, and the
-- keep-author trigger only pins user_id). The row then vanished from the owner's journey and, on
-- the owner's next sync, from their phone too, while staying hidden in the admin's journey.
--
-- Now only the owner of the journey a row is in, or the row's own author, can move it to another
-- journey. The everyday journal merge (the owner moving their own moments) keeps working.
-- Server-side code (service role, SQL editor) is not limited.

create or replace function public._keep_row_journey()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.trip_id is distinct from old.trip_id
     and current_user in ('authenticated', 'anon')
     and coalesce(public.trip_role(old.trip_id), '') <> 'owner'
     and old.user_id is distinct from auth.uid() then
    raise exception 'Only the journey''s owner can move this to another journey' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public._keep_row_journey() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['entries', 'expenses', 'itinerary_items', 'entry_media'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_keep_journey', t);
    execute format(
      'create trigger %I before update of trip_id on public.%I for each row execute function public._keep_row_journey()',
      t || '_keep_journey', t);
  end loop;
end $$;
