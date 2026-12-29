-- A photo or voice note can't be saved for an account that was deleted (its token can outlive it).
\set ON_ERROR_STOP 1
\pset pager off
\o /dev/null
set client_min_messages = warning;
reset role;

insert into auth.users (email, raw_user_meta_data) values
  ('gone@upload.test', '{"display_name":"Gita","username":"gita_u"}');
insert into tests.users select email, id from auth.users where email like '%@upload.test';

-- While the account exists: your own folder works, someone else's doesn't.
select tests.act_as('gone@upload.test');
insert into storage.objects (bucket_id, name) values ('entry-media', auth.uid() || '/trip/a.jpg');
select tests.expect_error($$insert into storage.objects (bucket_id, name) values ('entry-media', gen_random_uuid() || '/trip/b.jpg')$$);
reset role;

-- The account is deleted (the profile goes with it), but the phone still holds a valid token.
delete from storage.objects where bucket_id = 'entry-media' and name like (select id::text from tests.users where email = 'gone@upload.test') || '/%';
delete from auth.users where email = 'gone@upload.test';
select tests.check(not exists (select 1 from public.profiles p join tests.users u on u.id = p.id where u.email = 'gone@upload.test'), 'the profile went with the account');

select tests.act_as('gone@upload.test');
select tests.expect_error($$insert into storage.objects (bucket_id, name) values ('entry-media', auth.uid() || '/trip/late.jpg')$$);
reset role;
select tests.check(
  not exists (select 1 from storage.objects o join tests.users u on split_part(o.name, '/', 1) = u.id::text where u.email = 'gone@upload.test'),
  'nothing was left in the deleted account''s folder'
);
