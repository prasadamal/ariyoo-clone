// Wayfare sign-up check (Supabase Edge Function, Deno).
//
// Checks the name and username, then answers { verify: true }: the app falls back to Supabase's
// normal sign-up, which emails a confirmation link. Accounts are never created here already
// confirmed, because that let anyone claim someone else's email address (and so their account, once
// that person later signed in with Google, which links accounts by confirmed email).
//
// One narrow exception keeps the automated phone checks working: a ci-<digits>@example.com address
// (example.com is reserved; nobody owns a real mailbox there) is created confirmed, at most
// MAX_CI_ACCOUNTS at a time, but only if the device-check script approved that exact address first.
// The script approves with CI_SIGNUP_SECRET, which lives in GitHub and Supabase, never in the app.
// The checks delete their account at the end of every run.
// Deploy: supabase functions deploy signup --no-verify-jwt
//         supabase secrets set CI_SIGNUP_SECRET=<long random string>  (same value as the GitHub secret)
import { createClient } from 'jsr:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CI_EMAIL = /^ci-\d{10,16}@example\.com$/;
const MAX_CI_ACCOUNTS = 5;
/** How long an approval for a phone-check address lasts. */
const CI_APPROVAL_MINUTES = 120;

/** Compares two strings in constant time (a wrong secret takes as long to refuse as a near miss). */
function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-wayfare-ci-secret',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json(400, { error: 'Send JSON' });
  }
  // The device-check script approves this run's test addresses (needs the secret).
  if (input.approve_ci !== undefined) {
    const secret = Deno.env.get('CI_SIGNUP_SECRET') ?? '';
    const given = req.headers.get('x-wayfare-ci-secret') ?? '';
    if (secret.length < 16 || !sameSecret(given, secret)) return json(403, { error: 'Not allowed' });
    const emails = (Array.isArray(input.approve_ci) ? input.approve_ci : [])
      .map(e => String(e).trim().toLowerCase())
      .filter(e => CI_EMAIL.test(e))
      .slice(0, 4);
    if (!emails.length) return json(400, { error: 'Send ci- test addresses' });
    await admin.from('ci_signup_approvals').delete().lt('expires_at', new Date().toISOString());
    const expires_at = new Date(Date.now() + CI_APPROVAL_MINUTES * 60_000).toISOString();
    const { error } = await admin.from('ci_signup_approvals').upsert(emails.map(email => ({ email, expires_at })));
    if (error) return json(500, { error: 'Could not approve' });
    return json(200, { approved: emails.length });
  }

  const email = String(input.email ?? '').trim().toLowerCase();
  const password = String(input.password ?? '');
  const displayName = String(input.display_name ?? '').trim().replace(/\s+/g, ' ');
  const username = String(input.username ?? '').trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return json(400, { error: 'Enter a valid email address.' });
  if (password.length < 8 || password.length > 72) return json(400, { error: 'Password must be 8 to 72 characters.' });
  if (displayName.length < 2 || displayName.length > 60) return json(400, { error: 'Enter your name (2 to 60 characters).' });
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) return json(400, { error: 'Username: 3 to 24 letters, numbers, dots or underscores.' });

  const { data: taken } = await admin.from('profiles').select('id').eq('username', username).maybeSingle();
  if (taken) return json(409, { error: 'That username is taken. Try another.' });

  if (!CI_EMAIL.test(email)) return json(200, { verify: true });

  // A test address is made confirmed only if the device-check script approved it for this run.
  const { data: approval } = await admin
    .from('ci_signup_approvals')
    .select('email')
    .eq('email', email)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  if (!approval) return json(200, { verify: true });

  // Phone-check accounts only: cap how many can exist at once.
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const ciAccounts = (list?.users ?? []).filter(u => CI_EMAIL.test(u.email ?? '')).length;
  if (ciAccounts >= MAX_CI_ACCOUNTS) return json(429, { error: 'Too many test accounts. Try again later.' });

  const { error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName, username },
  });
  await admin.from('ci_signup_approvals').delete().eq('email', email);
  if (error) {
    const exists = /already|registered|exists/i.test(error.message);
    return json(exists ? 409 : 400, { error: exists ? 'An account with this email already exists. Try signing in.' : error.message });
  }
  return json(200, { ok: true });
});
