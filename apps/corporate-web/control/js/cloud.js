// Everything this page asks of the two servers, and who is signed in.
//
// There is one sign-in: the owner's account in Wayfare. Wayfare's database has the list of admins (admin_users), and each of
// its functions looks there. TwoTickets' server is given the same pass and asks Wayfare's database whether it is an admin's
// (server/services/ownerSignIn.js there). So nothing on this page decides who may do what: without an admin's pass both
// servers refuse, whatever somebody changes here.
const WF = window.WAYFARE_CONFIG;
const TT = 'https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1/admin';
const KEY = 'ariyoo-control';

export class Problem extends Error {
  constructor(message, { status = 0, code = '', details = null } = {}) { super(message); Object.assign(this, { status, code, details }); }
}

// ---- The pass --------------------------------------------------------------------------------------------------------------
let session = null;
let onOut = () => {};
export const whenSignedOut = run => { onOut = run; };
const places = [() => sessionStorage, () => localStorage];
function stored() {
  for (const place of places) { try { const got = JSON.parse(place().getItem(KEY) || 'null'); if (got?.refresh_token) return got; } catch { /* not allowed, or not ours */ } }
  return null;
}
/** `keep`: on this device until signed out. Otherwise it goes with the tab. */
function save(next) {
  session = next;
  for (const place of places) { try { place().removeItem(KEY); } catch { /* not allowed */ } }
  if (next) try { (next.keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(next)); } catch { /* then until the page is closed */ }
}
session = stored();
export const isSignedIn = () => Boolean(session);
export const myEmail = () => session?.user?.email || '';
export const myId = () => session?.user?.id || '';

async function send(url, { method = 'POST', headers = {}, body, wait = 30000 } = {}) {
  const limit = new AbortController(), timer = setTimeout(() => limit.abort(), wait);
  try {
    const res = await fetch(url, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body), signal: limit.signal, referrerPolicy: 'no-referrer' });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* a page of somebody's, not an answer */ }
    return { ok: res.ok, status: res.status, json };
  } catch {
    throw new Problem(limit.signal.aborted ? 'That took too long. It may still have worked: look again before you repeat it.' : 'No connection to the server.', { code: 'NO_ANSWER' });
  } finally { clearTimeout(timer); }
}

const auth = async (path, body) => {
  const { ok, status, json } = await send(`${WF.supabaseUrl}/auth/v1/${path}`, { headers: { apikey: WF.supabaseAnonKey }, body });
  if (!ok) throw new Problem(json?.error_description || json?.msg || json?.message || 'Sign-in failed', { status });
  return { access_token: json.access_token, refresh_token: json.refresh_token, user: { id: json.user?.id, email: json.user?.email } };
};
export const signInWithPassword = async (email, password, keep) => save({ ...await auth('token?grant_type=password', { email, password }), keep });

let renewing = null;
/** A new pass when the old one has run out (after an hour). One at a time, and another tab's new one is used too. */
function renew(old) {
  renewing ||= (async () => {
    const now = stored();
    if (now && now.access_token !== old) { session = now; return; }
    try { save({ ...await auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token }), keep: session.keep }); }
    catch (problem) { if (problem.status) { save(null); onOut('Please sign in again.'); } throw problem; }
  })().finally(() => { renewing = null; });
  return renewing;
}
async function withPass(call) {
  if (!session) throw new Problem('Signed out', { status: 401 });
  const pass = session.access_token;
  const first = await call(pass);
  if (first.status !== 401) return first;
  await renew(pass);
  return call(session.access_token);
}
/** Ends this pass on the server too. */
export async function signOut() {
  const pass = session?.access_token;
  save(null);
  if (pass) await send(`${WF.supabaseUrl}/auth/v1/logout?scope=local`, { headers: { apikey: WF.supabaseAnonKey, authorization: `Bearer ${pass}` }, wait: 5000 }).catch(() => null);
}

// ---- Google ----------------------------------------------------------------------------------------------------------------
// As Wayfare in the browser does it (apps/wayfare-mobile/src/lib/googleWebRules.ts): Google sends the answer to
// /wayfare/google/, which hands it to the page that began the trip (`to`). The client ID is public.
const GOOGLE_CLIENT = '534971964929-biga0qvh5e8vjjl88ta0imqckk0stnu3.apps.googleusercontent.com';
const TRIP = 'wayfare-google-trip';
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export async function goToGoogle(keep) {
  const trip = { state: hex(crypto.getRandomValues(new Uint8Array(16))), rawNonce: hex(crypto.getRandomValues(new Uint8Array(32))), at: Date.now(), to: 'control', keep };
  const nonce = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(trip.rawNonce))));
  localStorage.setItem(TRIP, JSON.stringify(trip));
  location.href = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: GOOGLE_CLIENT, redirect_uri: `${location.origin}/wayfare/google/`, response_type: 'id_token', scope: 'openid email profile', prompt: 'select_account', state: trip.state, nonce })}`;
}
/** Google's answer in the address, if this page asked for it. */
export async function backFromGoogle() {
  const got = new URLSearchParams(location.hash.replace(/^#\/?/, ''));
  if (!got.get('state')) return;
  history.replaceState(null, '', location.pathname);
  let trip = null;
  try { trip = JSON.parse(localStorage.getItem(TRIP) || 'null'); localStorage.removeItem(TRIP); } catch { /* not ours */ }
  if (!trip || trip.to !== 'control' || trip.state !== got.get('state') || Math.abs(Date.now() - trip.at) > 30 * 60000) return;
  if (!got.get('id_token')) { if (got.get('error') !== 'access_denied') throw new Problem('Google sign-in did not finish. Try again.'); return; }
  save({ ...await auth('token?grant_type=id_token', { provider: 'google', id_token: got.get('id_token'), nonce: trip.rawNonce }), keep: Boolean(trip.keep) });
}

// ---- Wayfare ---------------------------------------------------------------------------------------------------------------
const wayfare = async (path, options) => {
  const { ok, status, json } = await withPass(pass => send(WF.supabaseUrl + path, { ...options, headers: { apikey: WF.supabaseAnonKey, authorization: `Bearer ${pass}`, ...options?.headers } }));
  if (ok) return json;
  const code = json?.code || '';
  if (code === 'PGRST202') throw new Problem('Wayfare’s database doesn’t know this yet. It comes with the next database update.', { status, code });
  throw new Problem(json?.message || json?.error || `Wayfare’s server said no (${status})`, { status, code });
};
/** One of the database's functions. */
export const wf = (name, args = {}) => wayfare(`/rest/v1/rpc/${name}`, { body: args });
/** One of the edge functions (announce, remove-account). */
export const wfFunction = (name, body) => wayfare(`/functions/v1/${name}`, { body, wait: 150000 }).catch(problem => { throw problem.status === 404 && !problem.code && /said no/.test(problem.message) ? new Problem('This part of Wayfare’s server isn’t switched on yet.', { status: 404 }) : problem; });
/** Removes public files; answers which were there. */
export const wfRemoveFiles = (bucket, names) => (names.length ? wayfare(`/storage/v1/object/${bucket}`, { method: 'DELETE', body: { prefixes: names } }) : Promise.resolve([]));
export const wfPicture = path => (path ? `${WF.supabaseUrl}/storage/v1/object/public/avatars/${String(path).split('/').map(encodeURIComponent).join('/')}` : null);

// ---- TwoTickets ------------------------------------------------------------------------------------------------------------
export async function tt(path, { method = 'GET', body, wait = 45000 } = {}) {
  const { ok, status, json } = await withPass(pass => send(TT + path, { method, body, wait, headers: { authorization: `Bearer ${pass}`, 'x-region': 'ap-south-1' } }));
  if (ok) return json;
  if (status === 401) throw new Problem('TwoTickets’ server doesn’t accept this sign-in yet. It comes with the next server update.', { status, code: json?.code });
  if (status === 404 && !json?.code) throw new Problem('TwoTickets’ server doesn’t know this yet. It comes with the next server update.', { status });
  throw new Problem(json?.message || `TwoTickets’ server said no (${status})`, { status, code: json?.code || '', details: json?.details });
}
