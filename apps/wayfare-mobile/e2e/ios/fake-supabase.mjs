#!/usr/bin/env node
// A stand-in for Wayfare's Supabase project, for the checks on an iPhone simulator (ios-checks.sh). It signs in one
// invented traveller, takes whatever the app sends and hands back no rows, which is what a new account looks like.
// Nothing reaches the real project. Every change the app sends is written to requests.jsonl.
//
//   node e2e/ios/fake-supabase.mjs [port] [folder for requests.jsonl]
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const port = Number(process.argv[2] || 4020);
const out = process.argv[3] || '.';
mkdirSync(out, { recursive: true });
const log = path.join(out, 'requests.jsonl');
writeFileSync(log, '');

const id = '00000000-0000-4000-8000-000000000001';
const now = new Date().toISOString();
const user = {
  id, aud: 'authenticated', role: 'authenticated', email: 'mira@example.com', email_confirmed_at: now, confirmed_at: now,
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { display_name: 'Mira' }, identities: [], created_at: now, updated_at: now,
};
const profile = {
  id, username: 'mira_test', display_name: 'Mira', bio: null, avatar_path: null, avatar_url: null, home_region: null, home_country: null, travel_styles: [], languages: [],
  tier: 'free', privacy_default: 'private', is_discoverable: false, allow_messages: 'friends', guidelines_accepted_at: now, verified_km: 0, max_altitude_m: 0, trips_count: 0,
  followers_count: 0, following_count: 0, posts_count: 0, created_at: now, updated_at: now,
};
const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
// The app only reads the token's dates; nobody checks this signature.
const session = () => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, exp, iat: exp - 3600, role: 'authenticated', aud: 'authenticated', session_id: id })}.c3RhbmQtaW4`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'stand-in', user };
};

function answer(method, route, query, body, one) {
  if (route === '/auth/v1/settings') return [200, { external: { google: true, apple: true, email: true } }];
  if (route === '/auth/v1/token') return query.get('grant_type') === 'password' && body.password !== 'right-password' ? [400, { code: 'invalid_credentials', msg: 'Invalid login credentials' }] : [200, session()];
  if (route === '/auth/v1/user') return [200, user];
  if (route === '/auth/v1/logout') return [204];
  if (route.startsWith('/rest/v1/rpc/')) return [200, null];
  if (route === '/rest/v1/profiles') return [200, one ? profile : [profile]];
  if (route.startsWith('/rest/v1/')) {
    if (method !== 'GET' && method !== 'HEAD') return [201, one ? (Array.isArray(body) ? body[0] : body) : []];
    return one ? [406, { code: 'PGRST116', message: 'The result contains 0 rows' }] : [200, []];
  }
  if (route.startsWith('/functions/v1/')) return [200, { ok: true }];
  if (route.startsWith('/storage/v1/object/list/') || (route.startsWith('/storage/v1/') && method === 'DELETE')) return [200, []];
  if (route.startsWith('/storage/v1/')) return [200, { Key: 'stand-in', path: 'stand-in', signedURL: '/stand-in' }];
  return [404, { message: 'Not found' }];
}

createServer((req, res) => {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => {
    const address = new URL(req.url, 'http://x');
    let body = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* a photo, or nothing */ }
    if (req.method !== 'GET') appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), call: `${req.method} ${address.pathname}` })}\n`);
    const [status, data] = answer(req.method, address.pathname, address.searchParams, body, String(req.headers.accept).includes('pgrst.object'));
    if (status === 404) console.log(`not canned: ${req.method} ${address.pathname}`);
    res.writeHead(status, { 'content-type': 'application/json', 'content-range': '*/0' });
    res.end(data === undefined ? undefined : JSON.stringify(data));
  });
}).listen(port, () => console.log(`stand-in for Supabase on http://localhost:${port}`));
