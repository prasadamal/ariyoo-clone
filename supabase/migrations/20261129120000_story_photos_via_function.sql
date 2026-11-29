-- Story photos are no longer readable straight from storage by visitors who aren't signed in.
-- That rule (entry_media_storage_select_story) also let anyone LIST every story photo across all
-- users, with user and journey ids, without the story's link. The public story page now gets
-- short-lived links from the story-photos edge function, which signs only the photos of the
-- story whose share code it was given (and only while that link is on).
-- is_story_photo() stays: other checks and tests use it.
drop policy if exists entry_media_storage_select_story on storage.objects;
