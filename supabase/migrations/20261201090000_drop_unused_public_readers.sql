-- Two SECURITY DEFINER functions could be called by anyone, signed in or not, and nothing uses
-- them any more (Supabase security advisor: "Public Can Execute SECURITY DEFINER Function").
--
-- get_shared_trip: the old read-only trip link reader. Old links now open the story page
--   (docs/wayfare-share redirects there) and the app's share screen reads get_trip_story, which
--   takes the same link id and was already a superset of what this returned.
-- is_story_photo: backed the storage rule that let visitors read story photos straight from
--   storage. That rule was dropped in 20261129120000; the story page gets signed links from the
--   story-photos edge function instead.
--
-- The remaining anon-callable functions are public on purpose: get_trip_story (story page),
-- get_live_share (family live-location page), current_announcement (banner before sign-in) and
-- username_available (sign-up form).
drop function if exists public.get_shared_trip(text);
drop function if exists public.is_story_photo(text);
