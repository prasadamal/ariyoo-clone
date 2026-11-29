-- "Continue with Google" sign-ups: Google sends the person's name as full_name / name, not display_name.
-- Use it for the profile (it used to fall back to the start of the email address). Everything else
-- about the sign-up trigger is unchanged.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'traveller'), '@', 1)
  ), 60);
  v_seed text := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    split_part(coalesce(new.email, 'traveller'), '@', 1)
  );
  attempt int := 0;
begin
  loop
    begin
      insert into public.profiles (id, display_name, username)
      values (new.id, v_name, public.generate_username(v_seed))
      on conflict (id) do nothing;
      exit;
    exception when unique_violation then
      attempt := attempt + 1;
      if attempt >= 5 then
        insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;
        exit;
      end if;
    end;
  end loop;
  return new;
end;
$$;
