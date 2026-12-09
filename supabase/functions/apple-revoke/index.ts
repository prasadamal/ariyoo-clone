// Wayfare: revoke "Sign in with Apple" when an account is deleted (Supabase Edge Function, Deno).
//
// Apple requires apps that offer Sign in with Apple to revoke the person's Apple tokens when they
// delete their account (App Store guideline 5.1.1(v)). Supabase's native Apple sign-in keeps no
// Apple tokens, so the app asks Apple for a fresh one-time authorization code just before deleting
// (one Face ID tap) and sends it here. This function trades the code for a refresh token and revokes
// it. It refuses a code that belongs to a different Apple account than the signed-in person's.
//
// Deploy: supabase functions deploy apple-revoke          (JWT checked: only signed-in callers)
//         supabase secrets set APPLE_TEAM_ID=<10 characters> APPLE_KEY_ID=<10 characters> \
//           APPLE_CLIENT_ID=app.ariyoo.wayfare APPLE_PRIVATE_KEY="$(cat AuthKey_XXXXXXXXXX.p8)"
// The .p8 key is made in the Apple Developer account (Keys → + → Sign in with Apple). It is a
// secret: it lives only in Supabase's secrets, never in the repository or the app.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { decodeJwt, importPKCS8, SignJWT } from 'npm:jose@5.9.6';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

const env = (name: string) => Deno.env.get(name) ?? '';

/** Apple's "client secret": a short-lived ES256 token signed with the Sign in with Apple key. */
async function clientSecret() {
  const key = await importPKCS8(env('APPLE_PRIVATE_KEY'), 'ES256');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: env('APPLE_KEY_ID') })
    .setIssuer(env('APPLE_TEAM_ID'))
    .setIssuedAt()
    .setExpirationTime('5m')
    .setAudience('https://appleid.apple.com')
    .setSubject(env('APPLE_CLIENT_ID'))
    .sign(key);
}

async function apple(path: 'token' | 'revoke', form: Record<string, string>) {
  return fetch(`https://appleid.apple.com/auth/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!env('APPLE_PRIVATE_KEY') || !env('APPLE_KEY_ID') || !env('APPLE_TEAM_ID') || !env('APPLE_CLIENT_ID')) {
    return json(503, { error: 'Apple revocation is not set up' });
  }

  // Who is asking: the signed-in person, from their own session token.
  const users = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: me, error: meError } = await users.auth.getUser();
  if (meError || !me.user) return json(401, { error: 'Sign in again' });
  const appleIds = (me.user.identities ?? []).filter(i => i.provider === 'apple').map(i => String(i.id));
  if (!appleIds.length) return json(400, { error: 'This account does not use Sign in with Apple' });

  let code = '';
  try {
    code = String((await req.json())?.authorization_code ?? '');
  } catch {
    return json(400, { error: 'Send JSON' });
  }
  if (!code || code.length > 2048) return json(400, { error: 'Send authorization_code' });

  const secret = await clientSecret();
  const tokenRes = await apple('token', { client_id: env('APPLE_CLIENT_ID'), client_secret: secret, code, grant_type: 'authorization_code' });
  if (!tokenRes.ok) return json(502, { error: 'Apple did not accept the code' });
  const tokens = (await tokenRes.json()) as { refresh_token?: string; access_token?: string; id_token?: string };

  // Only revoke the signed-in person's own Apple account.
  const sub = tokens.id_token ? String(decodeJwt(tokens.id_token).sub ?? '') : '';
  if (!sub || !appleIds.includes(sub)) return json(403, { error: 'That Apple ID is not this account' });

  const token = tokens.refresh_token ?? tokens.access_token;
  if (!token) return json(502, { error: 'Apple sent no token' });
  const revokeRes = await apple('revoke', {
    client_id: env('APPLE_CLIENT_ID'),
    client_secret: secret,
    token,
    token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
  });
  if (!revokeRes.ok) return json(502, { error: 'Apple did not revoke' });
  return json(200, { revoked: true });
});
