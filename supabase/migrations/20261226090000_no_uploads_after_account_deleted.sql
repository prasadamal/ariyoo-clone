-- Wayfare: no photo or voice note can be saved to the cloud for an account that no longer exists.
--
-- Why: deleting an account removes its files first, then the account (delete_my_account). The phone's
-- sign-in token stays valid for up to an hour after that, and storage only checks the token, so an
-- upload that was still on its way (or a second phone signed in to the same account) could put a file
-- back into the deleted person's folder, where nobody can ever remove it. On 25 Dec 2026 seven photos
-- of one account deleted on 23 Dec were found in entry-media with no row pointing at them.
--
-- The profile row is deleted together with the account (profiles -> auth.users on delete cascade) and
-- is made at sign-up (handle_new_user), so "my profile exists" means "my account still exists".
--
-- The live database has two insert policies for entry-media that do the same thing (one from
-- 20261003120000_wayfare_media_storage.sql for role public, one made outside the migrations for role
-- authenticated). Permissive policies are OR-ed, so both are replaced by one.

drop policy if exists entry_media_storage_insert_own on storage.objects;
drop policy if exists entry_media_storage_insert on storage.objects;

create policy entry_media_storage_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'entry-media'
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );

-- Same for replacing a file in place (upsert): only while the account exists.
drop policy if exists entry_media_storage_update_own on storage.objects;
drop policy if exists entry_media_storage_update on storage.objects;

create policy entry_media_storage_update_own on storage.objects
  for update to authenticated
  using (
    bucket_id = 'entry-media'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'entry-media'
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );
