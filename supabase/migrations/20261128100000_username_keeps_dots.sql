-- The username picked at sign-up is kept exactly as chosen. The app allows dots ("amal.p"), but
-- generate_username stripped them, so a free "amal.p" was saved as "amalp" (APP-13).
create or replace function public.generate_username(p_seed text)
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  base text := lower(regexp_replace(coalesce(p_seed, ''), '[^a-zA-Z0-9_.]', '', 'g'));
  candidate text;
  i int := 0;
begin
  if char_length(base) < 3 then
    base := 'traveller';
  end if;
  base := left(base, 18);
  -- A valid, free choice (up to 24 characters) is used as it is.
  candidate := left(lower(regexp_replace(coalesce(p_seed, ''), '[^a-zA-Z0-9_.]', '', 'g')), 24);
  if char_length(candidate) < 3 then
    candidate := base;
  end if;
  while exists (select 1 from public.profiles where username = candidate) loop
    i := i + 1;
    if i > 40 then
      return 'traveller_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
    end if;
    candidate := base || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 5);
  end loop;
  return candidate;
end;
$$;

revoke all on function public.generate_username(text) from public, anon, authenticated;
