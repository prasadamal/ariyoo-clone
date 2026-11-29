-- Indexes for the 15 foreign keys the Supabase advisor flagged (unindexed_foreign_keys).
-- Deleting an account cascades through these columns; without an index each delete scans the
-- whole table. Additive only: no data or rules change.

create index if not exists app_announcements_created_by_idx on public.app_announcements (created_by);
create index if not exists app_events_user_id_idx on public.app_events (user_id);
create index if not exists app_feedback_user_id_idx on public.app_feedback (user_id);
create index if not exists board_posts_conversation_id_idx on public.board_posts (conversation_id);
create index if not exists board_posts_user_id_idx on public.board_posts (user_id);
create index if not exists board_requests_user_id_idx on public.board_requests (user_id);
create index if not exists conversations_created_by_idx on public.conversations (created_by);
create index if not exists conversations_board_post_id_idx on public.conversations (board_post_id);
create index if not exists notifications_actor_id_idx on public.notifications (actor_id);
create index if not exists place_tip_votes_user_id_idx on public.place_tip_votes (user_id);
create index if not exists place_tips_user_id_idx on public.place_tips (user_id);
create index if not exists post_comments_user_id_idx on public.post_comments (user_id);
create index if not exists posts_trip_id_idx on public.posts (trip_id);
create index if not exists posts_entry_id_idx on public.posts (entry_id);
create index if not exists trip_invites_created_by_idx on public.trip_invites (created_by);
