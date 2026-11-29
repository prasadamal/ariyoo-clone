-- Performance (Supabase advisor "auth_rls_initplan", 59 policies): a policy that calls auth.uid()
-- directly re-runs it for every row it checks. Wrapped as (select auth.uid()), Postgres runs it once
-- per query. The rules themselves are unchanged; only how often the user id is looked up.
do $$
declare
  p record;
  new_qual text;
  new_check text;
  stmt text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname in ('public', 'storage')
      and (coalesce(qual, '') ~ '(?<!SELECT )auth\.(uid|role|jwt)\(\)'
           or coalesce(with_check, '') ~ '(?<!SELECT )auth\.(uid|role|jwt)\(\)')
  loop
    new_qual := regexp_replace(p.qual, '(?<!SELECT )auth\.(uid|role|jwt)\(\)', '(select auth.\1())', 'g');
    new_check := regexp_replace(p.with_check, '(?<!SELECT )auth\.(uid|role|jwt)\(\)', '(select auth.\1())', 'g');
    stmt := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if new_qual is not null then stmt := stmt || format(' using (%s)', new_qual); end if;
    if new_check is not null then stmt := stmt || format(' with check (%s)', new_check); end if;
    execute stmt;
  end loop;
end $$;
