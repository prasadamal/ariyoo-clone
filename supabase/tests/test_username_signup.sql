-- The username chosen at sign-up is saved exactly as picked, dots included (APP-13).
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = warning;
reset role;
insert into auth.users (email, raw_user_meta_data) values
  ('dots@name.test', '{"display_name":"Dot","username":"amal.prasad"}'),
  ('long@name.test', '{"display_name":"Long","username":"a.very.long.user_name24x"}'),
  ('clash@name.test', '{"display_name":"Clash","username":"amal.prasad"}'),
  ('g.user@name.test', '{"full_name":"Gita Google","name":"Gita G","avatar_url":"x"}'),
  ('plain@name.test', '{}');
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
do $$
declare n text; u text;
begin
  select p.display_name, p.username into n, u from public.profiles p join auth.users a on a.id = p.id where a.email = 'g.user@name.test';
  if n is distinct from 'Gita Google' then raise exception 'google name not used: %', n; end if;
  if u is distinct from 'g.user' then raise exception 'google username not from email: %', u; end if;
  select p.display_name into n from public.profiles p join auth.users a on a.id = p.id where a.email = 'plain@name.test';
  if n is distinct from 'plain' then raise exception 'plain email fallback broken: %', n; end if;
end $$;
delete from auth.users where email like '%@name.test';
\o
\echo '  ok  sign-up keeps the chosen username'
