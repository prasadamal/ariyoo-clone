\set ON_ERROR_STOP 1
-- Visitors who aren't signed in get no storage read rule on journal photos at all.
select tests.check(
  not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('SELECT', 'ALL') and 'anon' = any(roles)
      and coalesce(qual, '') like '%entry-media%'
  ),
  'no anonymous read rule on entry-media (story photos come from the story-photos function)'
);
