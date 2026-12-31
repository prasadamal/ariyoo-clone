// A made-up Wayfare server for the browser tests: sign-in, tables, functions and files, all in memory. No test ever talks
// to the real one: whatever isn't answered here is refused and listed in `unknown`.
import { randomUUID } from 'node:crypto';

const HOST = 'https://ujtylwimukufmbungnju.supabase.co';
const base64url = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

export function makePerson(name = 'Test Traveller', username = 'test.traveller') {
  const id = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const user = { id, aud: 'authenticated', role: 'authenticated', email: 'traveller@example.com', email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: { full_name: name }, identities: [], created_at: new Date().toISOString() };
  const session = () => ({
    access_token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: id, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 86400 })}.test`,
    token_type: 'bearer', expires_in: 86400, expires_at: now + 86400, refresh_token: 'made-up', user,
  });
  return { id, user, session, profile: { id, username, display_name: name, bio: null, avatar_url: null, home_base: null, created_at: new Date().toISOString(), member_number: 7 } };
}

/** What the real database fills in by itself (supabase/migrations) and the app reads back. */
const DEFAULTS = { trips: { visibility: 'private', share_id: null } };

/** `with`: another person's Wayfare on the same server (Trip Partners), otherwise a server of one's own. */
export function makeCloud(person, { with: other } = {}) {
  const tables = other?.tables ?? {};
  (tables.profiles ??= []).push(person.profile);
  const files = other?.files ?? new Map();
  const calls = [];
  const unknown = [];
  let offline = false;

  const rows = table => (tables[table] ??= []);
  const matches = (row, params) =>
    [...params].every(([column, rule]) => {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and'].includes(column)) return true;
      const [, op, value] = /^([a-z]+)\.(.*)$/.exec(rule) ?? [];
      const own = row[column];
      if (op === 'eq') return String(own) === value;
      if (op === 'neq') return String(own) !== value;
      if (op === 'in') return value.slice(1, -1).split(',').map(v => v.replace(/^"|"$/g, '')).includes(String(own));
      if (op === 'is') return value === 'null' ? own == null : String(own) === value;
      if (op === 'gt') return own > value;
      if (op === 'gte') return own >= value;
      if (op === 'lt') return own < value;
      return true;
    });

  // Trip Partners, as far as the screens need it. What the real server allows is tested in supabase/tests.
  const me = person.id;
  const face = id => { const { username, display_name } = rows('profiles').find(p => p.id === id); return { user_id: id, username, display_name, avatar_path: null }; };
  const trip = id => rows('trips').find(t => t.id === id);
  const inTrip = id => rows('trip_members').filter(m => m.trip_id === id);
  const myTrips = () => rows('trip_members').filter(m => m.user_id === me).map(m => trip(m.trip_id));
  const ownerOf = t => { const { username, display_name } = face(t.user_id); return { owner_id: t.user_id, owner_username: username, owner_name: display_name }; };
  const invitee = args => {
    const found = rows('profiles').find(p => p.username === args.p_username);
    return found ? { status: found.id === me ? 'self' : inTrip(args.p_trip).some(m => m.user_id === found.id) ? 'already' : 'ok', ...face(found.id) } : { status: 'none', user_id: null, username: null, display_name: null, avatar_path: null };
  };
  /** Someone else's rows are seen only in a trip both are in; a partner never gets the trip's own row. */
  const mayRead = (table, row) => {
    if (table === 'profiles' || !row.user_id || row.user_id === me) return true;
    return ['entries', 'entry_media'].includes(table) && (trip(row.trip_id)?.user_id === me || inTrip(row.trip_id).some(m => m.user_id === me));
  };

  const rpc = {
    my_trip_shares: () => [
      ...myTrips().map(t => ({ trip_id: t.id, role: 'partner', ...ownerOf(t), people: inTrip(t.id).length + 1 })),
      ...rows('trips').filter(t => t.user_id === me && inTrip(t.id).length).map(t => ({ trip_id: t.id, role: 'owner', owner_id: me, owner_username: null, owner_name: null, people: inTrip(t.id).length + 1 })),
    ],
    my_trips_with_left_moments: () => rows('trips').filter(t => t.user_id === me && !inTrip(t.id).length && rows('entries').some(e => e.trip_id === t.id && e.user_id !== me)).map(t => t.id),
    my_partner_invites: () => rows('trip_partner_invites').filter(i => i.user_id === me).map(({ trip_id, invited_at }) => ({ trip_id, title: trip(trip_id).title, destination: trip(trip_id).destination, starts_on: trip(trip_id).starts_on, ends_on: trip(trip_id).ends_on, ...ownerOf(trip(trip_id)), owner_avatar_path: null, invited_at, ends_at: invited_at })),
    partner_trip_cards: () => myTrips().map(t => ({ trip_id: t.id, title: t.title, trip_type: t.trip_type, destination: t.destination, starts_on: t.starts_on, ends_on: t.ends_on, status: t.status, created_at: t.created_at, updated_at: t.updated_at, ...ownerOf(t), can_add: !t.partners_paused })),
    preview_trip_partner: args => [invitee(args)],
    invite_trip_partner: args => {
      const found = invitee(args);
      if (found.status === 'ok') rows('trip_partner_invites').push({ trip_id: args.p_trip, user_id: found.user_id, invited_at: new Date().toISOString() });
      return [found];
    },
    trip_partner_invites_for: args => rows('trip_partner_invites').filter(i => i.trip_id === args.p_trip).map(i => ({ ...face(i.user_id), invited_at: i.invited_at })),
    answer_trip_partner_invite: args => {
      tables.trip_partner_invites = rows('trip_partner_invites').filter(i => !(i.trip_id === args.p_trip && i.user_id === me));
      if (args.p_accept) rows('trip_members').push({ trip_id: args.p_trip, user_id: me, role: 'partner' });
      return args.p_accept ? 'accepted' : 'declined';
    },
    set_trip_partners_paused: args => void (trip(args.p_trip).partners_paused = args.p_paused),
    remove_trip_partner: args => void (tables.trip_members = rows('trip_members').filter(m => !(m.trip_id === args.p_trip && m.user_id === args.p_user))),
    my_member_number: () => 7,
    current_announcement: () => null,
    refresh_my_stats: () => null,
    trip_people: args => (trip(args.p_trip) ? [{ ...face(trip(args.p_trip).user_id), role: 'owner' }, ...inTrip(args.p_trip).map(m => ({ ...face(m.user_id), role: m.role }))] : []),
    delete_my_account: () => null,
    register_push_token: args => {
      tables.push_tokens = [...rows('push_tokens').filter(t => t.token !== args.p_token), { token: args.p_token, platform: args.p_platform, user_id: me }];
    },
    get_live_share: args => {
      const live = rows('live_shares').find(l => l.id === args.p_id);
      return live ? [{ ...live, active: !live.ended_at, display_name: person.profile.display_name }] : [];
    },
  };

  // A pass for a private file is another one each time, as from the real server.
  let passes = 0;
  /** `wait`: how long a photo is on its way. `refuse`: none can be loaded. */
  const pictures = { wait: 0, refuse: false };
  async function handle(route) {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (offline) return route.abort('internetdisconnected');
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    calls.push(`${method} ${url.pathname}`);
    const json = (body, status = 200, headers = {}) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...headers }, body: body === undefined ? '' : JSON.stringify(body) });
    const path = url.pathname;
    if (path === '/auth/v1/settings') return json({ external: { google: true, email: true, apple: false } });
    if (path === '/auth/v1/token') return json(person.session());
    if (path === '/auth/v1/user') return json(person.user);
    if (path === '/auth/v1/logout') return json(undefined, 204);
    if (path.startsWith('/rest/v1/rpc/')) {
      const name = path.slice('/rest/v1/rpc/'.length);
      if (rpc[name]) return json(rpc[name](request.postDataJSON() ?? {}));
      unknown.push(`rpc ${name}`);
      return json({ message: `no function ${name}`, code: 'PGRST202' }, 404);
    }
    if (path.startsWith('/rest/v1/')) {
      const table = path.slice('/rest/v1/'.length);
      const wantsOne = (request.headers().accept ?? '').includes('vnd.pgrst.object');
      const back = /return=representation/.test(request.headers().prefer ?? '');
      const answer = list => (wantsOne ? (list.length === 1 ? json(list[0]) : json({ code: 'PGRST116', message: 'no row', details: `The result contains ${list.length} rows` }, 406)) : json(list, 200, { 'content-range': `0-${Math.max(0, list.length - 1)}/${list.length}` }));
      if (method === 'GET' || method === 'HEAD') {
        let list = rows(table).filter(r => mayRead(table, r) && matches(r, url.searchParams));
        for (const part of (url.searchParams.get('order') ?? '').split(',').filter(Boolean).reverse()) {
          const [column, way] = part.split('.');
          list = [...list].sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0) * (way === 'desc' ? -1 : 1));
        }
        const from = Number(url.searchParams.get('offset') ?? 0);
        return answer(list.slice(from, from + Number(url.searchParams.get('limit') ?? 1000)));
      }
      const body = method === 'DELETE' ? null : request.postDataJSON();
      if (method === 'POST') {
        const made = [body].flat().map(row => {
          const key = (url.searchParams.get('on_conflict') ?? 'id').split(',');
          const known = rows(table).find(r => key.every(k => r[k] === row[k]) && row[key[0]] !== undefined);
          if (known) return Object.assign(known, row);
          const fresh = { id: randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...DEFAULTS[table], ...row };
          rows(table).push(fresh);
          return fresh;
        });
        return back ? answer(made) : json(undefined, 201);
      }
      const hit = rows(table).filter(r => matches(r, url.searchParams));
      if (method === 'PATCH') for (const r of hit) Object.assign(r, body);
      if (method === 'DELETE') tables[table] = rows(table).filter(r => !hit.includes(r));
      return back ? answer(hit) : json(undefined, 204);
    }
    if (path.startsWith('/storage/v1/')) {
      const file = path.replace('/storage/v1/object/', '').replace(/^sign\//, '');
      if (path.startsWith('/storage/v1/object/sign/') && method === 'POST') {
        const body = request.postDataJSON();
        if (body.paths) return json(body.paths.map(p => ({ path: p, signedURL: files.has(`${file}/${p}`) ? `/object/sign/${file}/${p}?token=t${++passes}` : null, error: files.has(`${file}/${p}`) ? null : 'not found' })));
        return files.has(file) ? json({ signedURL: `/object/sign/${file}?token=t${++passes}` }) : json({ message: 'Object not found' }, 404);
      }
      if (method === 'GET') {
        if (pictures.wait) await new Promise(resolve => setTimeout(resolve, pictures.wait));
        if (pictures.refuse) return json({ message: 'not now' }, 503);
        const kept = files.get(file) ?? files.get(file.replace(/^(public|authenticated)\//, ''));
        return kept ? route.fulfill({ status: 200, headers: { ...cors, 'content-type': kept.type }, body: kept.body }) : json({ message: 'Object not found' }, 404);
      }
      if (method === 'DELETE') {
        for (const p of request.postDataJSON()?.prefixes ?? []) files.delete(`${file}/${p}`);
        return json([]);
      }
      files.set(file, { type: request.headers()['content-type'] ?? '', body: request.postDataBuffer() });
      return json({ Key: file, Id: randomUUID() });
    }
    // The public key a browser signs up for news with (supabase/functions/announce).
    if (path === '/functions/v1/announce') return json({ key: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url') });
    unknown.push(`${method} ${path}`);
    return json({ message: 'not in the made-up server' }, 404);
  }

  return {
    tables, files, calls, unknown, rows, rpc, pictures,
    set offline(value) { offline = value; },
    attach: context => context.route(`${HOST}/**`, handle),
    /** Signed in before the first page opens. */
    signIn: context => context.addInitScript(([key, value]) => { if (!localStorage.getItem(key) && !sessionStorage.getItem('wf-test-out')) localStorage.setItem(key, value); }, ['sb-ujtylwimukufmbungnju-auth-token', JSON.stringify(person.session())]),
  };
}
