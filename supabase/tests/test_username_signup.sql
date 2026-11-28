-- The username chosen at sign-up is saved exactly as picked, dots included (APP-13).
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = warning;
reset role;
insert into auth.users (email, raw_user_meta_data) values
  ('dots@name.test', '{"display_name":"Dot","username":"amal.prasad"}'),
  ('long@name.test', '{"display_name":"Long","username":"a.very.long.user_name24x"}'),
  ('clash@name.test', '{"display_name":"Clash","username":"amal.prasad"}');
do $$
declare u text;
begin
  select p.username into u from public.profiles p join auth.users a on a.id = p.id where a.email = 'dots@name.test';
  if u is distinct from 'amal.prasad' then raise exception 'dots dropped: %', u; end if;
  select p.username into u from public.profiles p join auth.users a on a.id = p.id where a.email = 'long@name.test';
  if u is distinct from 'a.very.long.user_name24x' then raise exception '24-char name cut: %', u; end if;
  select p.username into u from public.profiles p join auth.users a on a.id = p.id where a.email = 'clash@name.test';
  if u = 'amal.prasad' or u is null then raise exception 'clash not resolved: %', u; end if;
end $$;
delete from auth.users where email like '%@name.test';
\o
\echo '  ok  sign-up keeps the chosen username'
