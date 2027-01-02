// Removes somebody's Wayfare account when they ask for it or it has to go (Supabase Edge Function, Deno).
//
// Called by the admin app (apps/corporate-web/control) with the admin's own sign-in: { user, username, reason }. The rules
// are in the database (20270103090000_admin_app.sql): admin_person_remove_start runs as the caller and refuses anyone who
// isn't an admin, an admin's account, and a username that isn't the person's. It also writes the log and signs them out.
// If this stops halfway, the account is still there, suspended, and the same request carries on.
//
// Deploy: supabase functions deploy remove-account --no-verify-jwt   (it checks the caller itself; browsers ask without a sign-in)
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { removeAccount, type Cloud } from './remove.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const cloud = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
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
  const authorization = req.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return json(401, { error: 'Sign in first' });
  let ask: Record<string, unknown>;
  try {
    ask = (await req.json()) ?? {};
  } catch {
    return json(400, { error: 'Send JSON' });
  }
  const user = String(ask.user ?? '').toLowerCase();
  const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error, status } = await caller.rpc('admin_person_remove_start', { p_user: user, p_typed: String(ask.username ?? ''), p_reason: String(ask.reason ?? '') });
  if (error) return json(status === 401 ? 401 : error.code === '42501' ? 403 : error.code === 'P0002' ? 404 : 400, { error: error.message });
  try {
    const { files } = await removeAccount(cloud as unknown as Cloud, user, (data as { share_ids: string[] }).share_ids);
    return json(200, { removed: true, files });
  } catch (problem) {
    console.error('remove-account', problem instanceof Error ? problem.message : String(problem));
    return json(502, { error: 'Not everything could be removed yet. They are signed out and can’t sign in. Try again in a minute: it carries on where it stopped.' });
  }
});
