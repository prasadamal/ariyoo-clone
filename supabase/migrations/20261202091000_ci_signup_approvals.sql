-- Phone-check accounts (ci-<digits>@example.com) are created already confirmed only when that exact
-- address was approved first. The device-check script approves this run's addresses by calling the
-- signup function with a secret that lives only in GitHub and Supabase, never in the app. Without an
-- approval, a ci- address gets the normal sign-up (a confirmation email), like everyone else.
create table if not exists public.ci_signup_approvals (
  email text primary key check (email ~ '^ci-[0-9]{10,16}@example\.com$'),
  expires_at timestamptz not null
);
alter table public.ci_signup_approvals enable row level security;
-- Only the signup function (service role) reads or writes it.
revoke all on public.ci_signup_approvals from anon, authenticated;
