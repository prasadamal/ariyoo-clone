// Wayfare story photos (Supabase Edge Function, Deno).
//
// The public story page (wayfare-story) sends its share code; this returns short-lived links for
// that story's photos only. Photos are never readable straight from storage without signing in, so
// nobody can list or fetch story photos without the story's link.
// Deploy: supabase functions deploy story-photos --no-verify-jwt
import { createClient } from 'jsr:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  let share = '';
  try {
    share = String((await req.json())?.share ?? '').trim();
  } catch {
    return json(400, { error: 'Send JSON' });
  }
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(share)) return json(400, { error: 'Bad link' });

  // The same check the page uses: a live story link for a real journey (null when it's off).
  const { data: story, error } = await admin.rpc('get_trip_story', { p_share_id: share });
  if (error || !story) return json(404, { error: 'Story not found' });
  const paths: string[] = ((story as { moments?: { photos?: string[] }[] }).moments ?? [])
    .flatMap(m => m.photos ?? [])
    .filter(p => typeof p === 'string')
    .slice(0, 500);
  if (!paths.length) return json(200, { urls: {} });

  const { data: signed, error: signError } = await admin.storage.from('entry-media').createSignedUrls(paths, 600);
  if (signError) return json(500, { error: 'Could not load photos' });
  const urls: Record<string, string> = {};
  for (const s of signed ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
  return json(200, { urls });
});
