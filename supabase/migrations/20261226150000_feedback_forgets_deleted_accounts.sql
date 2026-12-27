-- Feedback stays after its writer deletes their account, "without your account attached" (privacy policy,
-- section 7). The account's id was cleared, but the reply address, which the app fills in with the account's
-- email, stayed. It now goes with the account. The message itself is kept.
create or replace function public._app_feedback_forget_contact()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.contact := null;
  return new;
end;
$$;
revoke all on function public._app_feedback_forget_contact() from public, anon, authenticated;

drop trigger if exists app_feedback_forget_contact on public.app_feedback;
create trigger app_feedback_forget_contact
  before update of user_id on public.app_feedback
  for each row
  when (old.user_id is not null and new.user_id is null)
  execute function public._app_feedback_forget_contact();
