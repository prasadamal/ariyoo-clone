// Made-up servers for the browser test of /control (tests/control.mjs): Wayfare's database and functions, and TwoTickets'
// server, answering as the real ones do. Everybody and everything in here is invented.
export const WF = 'https://ujtylwimukufmbungnju.supabase.co';
export const TT = 'https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1/admin';
const ago = days => new Date(Date.now() - days * 86400000).toISOString();
const dayOf = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const picture = (w, h, fill, text = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/><text x="50%" y="52%" text-anchor="middle" font-family="sans-serif" font-size="${w / 9}" fill="#fff">${text}</text></svg>`;
const COLOURS = ['#7d4f50', '#345995', '#3d6b4f', '#8a6d3b', '#5b4b8a', '#2f6f7a', '#934b6b', '#5f6b3c', '#7a5230', '#40507a'];

const ME = '00000000-0000-4000-8000-000000000001';
export const LENA = '00000000-0000-4000-8000-0000000000a1', TOM = '00000000-0000-4000-8000-0000000000b2', NIA = '00000000-0000-4000-8000-0000000000c3';
const TITLES = ['Quiet Harbour', 'The Ninth Lamp', 'Rain on Tin', 'Kadal Kaatru', 'Paper Moons', 'A Small Fire', 'Night Ferry', 'The Cartographer', 'Mango Season', 'Two Left Shoes', 'The Long Table', 'Salt Road'];
const LANGS = ['Malayalam', 'English', 'Hindi', 'Tamil', 'French', 'English', 'Malayalam', 'Korean', 'Telugu', 'English', 'Italian', 'Spanish'];

export function servers() {
  const calls = [];
  const state = {
    admin: true, ttKnows: true, passes: 1, expired: false,
    films: TITLES.map((title, i) => ({ id: i < 10 ? 100 + i : 1000000 + i, title, year: 1994 + i * 2, language: LANGS[i], genres: ['Drama', i % 2 ? 'Crime' : 'Romance'], names: [], directors: ['Mira Sen'], actors: ['Jo Park', 'Anil K'], music: ['R. Das'], outOn: null, daily: true, hidden: false, edited: [], source: i < 10 ? 'catalog' : 'imdb', imdbId: `tt00${10000 + i}`, wikidataId: null, posterKind: 'automatic', poster: `https://kounpkxjjkuoabbofgay.supabase.co/p/${i}.svg`, yearLists: i === 11 ? [{ year: 2016, times: 3, hidden: false }] : [] })),
    tt: [
      { id: LENA, name: 'Lena Varma', email: 'lena@example.com', age: 27, country: 'India', city: 'Kochi', bio: 'Second row, aisle seat.', photoUrl: 'https://kounpkxjjkuoabbofgay.supabase.co/p/face.svg', joined: ago(40), lastActive: ago(0.05), suspended: false, verification: 'pending', plusUntil: null, films: 212 },
      { id: TOM, name: 'Tom Okoro', email: 'tom@example.com', age: 31, country: 'Germany', city: 'Berlin', bio: '', photoUrl: null, joined: ago(5), lastActive: ago(2), suspended: false, verification: 'unverified', plusUntil: null, films: 34 }
    ],
    wf: [{ id: NIA, username: 'nia.walks', name: 'Nia Roy', email: 'nia@example.com', bio: 'Trains, mostly.', avatar: `${NIA}/me.jpg`, country: 'India', joined: ago(90), last_active: ago(0.3), suspended: false, is_admin: false, links: 2, sessions: 2 }, { id: ME, username: 'owner', name: 'The Owner', email: 'owner@example.com', bio: null, avatar: null, country: 'India', joined: ago(300), last_active: ago(0), suspended: false, is_admin: true, links: 0, sessions: 1 }, { id: '00000000-0000-4000-8000-0000000000d4', username: 'lena.v', name: 'Lena V', email: 'lena@example.com', bio: null, avatar: null, country: 'India', joined: ago(20), last_active: ago(1), suspended: false, is_admin: false, links: 0, sessions: 1 }],
    reports: [{ id: 11, reason: 'spam', details: 'Sends the same link to everyone.', status: 'open', at: ago(0.4), by: LENA, about: TOM }, { id: 12, reason: 'underage', details: 'Says they are 16.', status: 'open', at: ago(0.1), by: LENA, about: TOM }],
    wfReports: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', reason: 'harassment', details: null, status: 'open', at: ago(0.2), type: 'tip', words: 'Rude words about a place.', hidden: false }],
    feedback: [{ id: 5, category: 'idea', message: 'Please add a dark ticket.', app_version: '1.6.10', platform: 'android', status: 'new', created_at: ago(1) }],
    wfFeedback: [{ id: 9, created_at: ago(2), username: 'nia.walks', contact: 'nia@example.com', message: 'The map is slow on trains.', platform: 'android', app_version: '1.0.0', handled_at: null }],
    days: Array.from({ length: 7 }, (_, d) => ({ day: dayOf(d), number: 40 + d, today: d === 0, changed: false, faceOff: null, ids: Array.from({ length: 10 }, (_, i) => 100 + i) })),
    byHand: {}, sent: { tt: [], wf: [] }, log: [], banner: null, platform: { maleCount: 14, femaleCount: 11, otherCount: 2, maleTarget: 500, femaleTarget: 500, countryTarget: 150, openCountries: [], closedByAdmin: true, datingLaunched: false, datingLaunchedAt: null, totalRegistered: 27, progressPercent: 2 }
  };
  const film = id => state.films.find(one => one.id === Number(id));
  const shownFilm = one => ({ ...one, numbers: { liked: 41, disliked: 6, so_so: 12, not_seen: 20, diary: 9, watchlist: 14, favourite: 2, added: 1, days: [] }, canMerge: one.id >= 1000000 });
  const listed = one => ({ id: one.id, title: one.title, year: one.year, language: one.language, genres: one.genres, poster: one.poster, daily: one.daily, outOn: one.outOn, added: 0, edited: one.edited.length > 0, hidden: one.hidden, answers: 40 });
  const days = () => state.days.map(one => ({ ...one, films: one.ids.map(id => { const f = film(id); return { id, title: f.title, year: f.year, language: f.language, poster: f.poster, label: 'Our pick today', note: '', byHand: Boolean(state.byHand[`${one.day}${id}`]) }; }) }));
  const person = one => ({ ...one, prompts: [{ key: 'snack', question: 'My cinema snack:', answer: 'Salted popcorn' }], deleted: false, emailConfirmed: true, signsInWith: ['google'], gender: one.id === LENA ? 'female' : 'male', hobbies: ['Running'], language: 'Malayalam', meeting: 'friends', inviteCode: `${one.name.slice(0, 4).trim().toUpperCase()}7`, streak: { now: 6, best: 14 }, loved: [{ title: 'Night Ferry', year: 2006 }], hated: [], numbers: { films: one.films, loved: 88, not_seen: 60, last_answer: ago(0), days: 20, diary: 12, watchlist: 9, friends: 3, matches: 0, challenges: 2, invited: 1, blocked: 0, blocked_by: one.id === TOM ? 2 : 0, devices: 1, sessions: 2 }, reports: state.reports.filter(r => r.about === one.id).map(({ id, reason, details, status, at }) => ({ id, reason, details, status, at })), reported: 0 });
  const wfPerson = one => ({ id: one.id, username: one.username, name: one.name, bio: one.bio, avatar: one.avatar, country: one.country, email: one.email, email_confirmed: true, signs_in_with: ['google'], joined: one.joined, last_active: one.last_active, suspended: one.suspended, is_admin: one.is_admin, numbers: { journeys: 7, moments: 143, photos: 611, voice: 8, joined_journeys: 1, shared_links: one.links, devices: 1, sessions: one.sessions, blocked_by: 0, reported_by_them: 0 }, reports: [], feedback: [] });
  const many = n => Array.from({ length: n }, (_, i) => dayOf(i - n + 1));
  const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  const no = (status, code, message, details) => json({ message, code, ...(details && { details }) }, status);
  const note = (action, type, target, details = {}) => state.log.unshift({ id: state.log.length + 1, action, type, target: String(target), details, at: new Date().toISOString() });
  const overview = () => ({ people: 27, new_7d: 6, active_1d: 9, active_7d: 19, suspended: 0, reports: state.reports.filter(one => one.status === 'open').length, underage: state.reports.some(one => one.reason === 'underage' && one.status === 'open') ? 1 : 0, badges: state.tt.filter(one => one.verification === 'pending').length, feedback: state.feedback.filter(one => one.status === 'new').length, films: 3804, upcoming: 31, added: 12, hidden: 0, played_today: 8, by_day: many(14).map((day, i) => ({ day, new: [0, 1, 0, 2, 3, 1, 0, 0, 4, 1, 2, 1, 2, 1][i], played: [3, 4, 4, 5, 7, 6, 5, 6, 9, 8, 7, 9, 10, 8][i] })) });
  const sentAs = (app, audience, words, people) => { const one = { id: state.sent[app].length + 1, audience, ...words, status: 'sent', people, devices: people, accepted: people, refused: 0, errors: {}, tickets: people, receipts: { ok: people, refused: 0, waiting: 0, errors: {} }, arrived: true, canCheck: false, createdAt: new Date().toISOString(), created_at: new Date().toISOString() }; state.sent[app].unshift(one); return one; };

  // ---- TwoTickets ----
  function films(method, path, query, body) {
    if (path === '/films' && method === 'GET') { const q = (query.get('q') || '').toLowerCase(), f = query.get('filter') || 'all'; const hits = state.films.filter(one => one.title.toLowerCase().includes(q) && (f === 'hidden' ? one.hidden : f === 'edited' ? one.edited.length : true)); return json({ films: hits.map(listed), total: hits.length, more: false }); }
    if (path === '/films/lookup') return json({ ready: true, films: /nothing/.test(query.get('q')) ? [] : [{ tmdbId: 77, title: 'Lantern Street', original: 'Vilakku Theruvu', year: 2026, date: '2026-11-20', language: 'Malayalam', preview: 'https://image.tmdb.org/t/p/w185/abcdef.jpg', ours: null }, { tmdbId: 78, title: 'Salt Road', original: null, year: 2016, date: '2016-05-01', language: 'Spanish', preview: null, ours: { id: 1000011, title: 'Salt Road', year: 2016 } }] });
    if (path === '/films' && method === 'POST') {
      if (!body.tmdbId && body.title === 'Salt Road' && !body.anyway) return no(409, 'FILM_EXISTS', 'Salt Road (2016) is there already', { film: { id: 1000011, title: 'Salt Road', year: 2016 } });
      const one = { ...state.films[0], id: 1000000 + state.films.length, title: body.title || 'Lantern Street', year: body.year || 2026, language: body.language || 'Malayalam', genres: body.genres || ['Drama'], directors: body.directors || [], actors: body.actors || [], music: body.music || [], outOn: body.outOn || null, edited: [], source: body.tmdbId ? 'imdb' : 'manual', yearLists: [] };
      state.films.push(one); note('film_add', 'film', one.id); return json({ added: true, film: shownFilm(one) }, 201);
    }
    const [, , id, part] = path.split('/'), one = film(id);
    if (!one) return no(404, 'NOT_FOUND', 'Film not found');
    if (!part && method === 'GET') return json({ film: shownFilm(one) });
    if (!part && method === 'PATCH') { for (const [key, value] of Object.entries(body)) { if (key === 'hidden') { one.hidden = value; note(value ? 'film_hide' : 'film_show', 'film', one.id, { title: one.title }); continue; } const name = key === 'outOn' ? 'out_on' : key; if (value === null) { one.edited = one.edited.filter(each => each !== name); continue; } one[key] = value; if (!one.edited.includes(name)) one.edited.push(name); } return json({ film: shownFilm(one) }); }
    if (part === 'posters') return json({ now: one.poster, automatic: one.poster, chosen: one.chosen || null, tmdbId: 77, failed: [], choices: [{ from: 'OMDb', link: 'https://m.media-amazon.com/images/M/one.jpg', preview: 'https://m.media-amazon.com/images/M/one.jpg', language: null, width: null, height: null }, ...Array.from({ length: 8 }, (_, i) => ({ from: 'TMDB', link: `https://image.tmdb.org/t/p/original/p${i}.jpg`, preview: `https://image.tmdb.org/t/p/w342/p${i}.jpg`, language: ['Malayalam', 'English', null][i % 3], width: 2000, height: 3000 }))] });
    if (part === 'poster') { one.chosen = body.poster; one.posterKind = body.poster === 'none' ? 'none' : body.poster ? 'chosen' : 'automatic'; note('film_poster', 'film', one.id, { title: one.title }); return json({ film: shownFilm(one) }); }
    if (part === 'merge') { state.films = state.films.filter(each => each !== one); note('film_merge', 'film', body.into, { title: one.title }); return json({ film: shownFilm(film(body.into)), moved: { ratings: 4, diary: 1, saved: 0 } }); }
    if (part === 'year-list') { one.yearLists.find(each => each.year === body.year).hidden = body.hidden; return json({ film: shownFilm(one) }); }
  }
  function people(method, path, query, body) {
    const [, , id, part] = path.split('/');
    if (!id) { const q = (query.get('q') || '').toLowerCase(), f = query.get('filter'); const hits = state.tt.filter(one => `${one.name} ${one.email}`.toLowerCase().includes(q) && (f === 'suspended' ? one.suspended : f === 'waiting' ? one.verification === 'pending' : true)); return json({ people: hits, total: hits.length, more: false }); }
    const one = state.tt.find(each => each.id === id);
    if (!one) return no(404, 'NOT_FOUND', 'User not found');
    if (method === 'GET') { note('person_view', 'user', id); return json({ person: person(one) }); }
    if (method === 'PATCH') { if (body.name === 'Nobody') return no(400, 'VALIDATION_ERROR', 'That name isn’t allowed', { name: ['That name isn’t allowed'] }); Object.assign(one, body); note('person_edit', 'user', id, { fields: Object.keys(body) }); return json({ person: person(one) }); }
    if (method === 'POST') return json({ person: person(one) });
    if (body.name.trim().toLowerCase() !== one.name.toLowerCase()) return no(400, 'NAME_DIFFERS', 'The name isn’t theirs');
    state.tt = state.tt.filter(each => each !== one); note('person_delete', 'user', id); return json({ ok: true });
  }
  function twoTickets(method, url, body) {
    const path = url.pathname.replace('/functions/v1/api/v1/admin', ''), query = url.searchParams;
    if (!state.ttKnows) return no(401, 'UNAUTHORIZED', 'Invalid admin key');
    if (path.startsWith('/films')) return films(method, path, query, body);
    if (path.startsWith('/people')) return people(method, path, query, body);
    if (path === '/overview') return json({ overview: overview() });
    if (path === '/log') return json({ entries: state.log, more: false });
    if (path === '/days') return json({ days: days() });
    const swap = /^\/days\/([\d-]+)(\/swap)?$/.exec(path);
    if (swap) { const one = state.days.find(each => each.day === swap[1]); if (method === 'DELETE') { one.ids = Array.from({ length: 10 }, (_, i) => 100 + i); one.changed = false; return json({ days: days() }); } one.ids = one.ids.map(id => (id === body.out ? body.in : id)); one.changed = true; state.byHand[`${one.day}${body.in}`] = true; note('day_swap', 'day', one.day); return json({ people: 3, days: days() }); }
    const card = id => { const one = state.tt.find(each => each.id === id); return one && { id, name: one.name, age: one.age, country: one.country, bio: one.bio, prompts: [], photoUrl: one.photoUrl, suspended: one.suspended, deleted: false }; };
    if (path === '/moderation/queue') return json({ items: state.reports.filter(one => query.get('status') === 'all' || ['open', 'reviewing'].includes(one.status)).map(one => ({ id: one.id, report_id: one.id, status: one.status, created_at: one.at, report: { reason: one.reason, details: one.details }, reporter: card(one.by), reported: card(one.about) && { ...card(one.about), reports: 2, reporters: 1 } })) });
    const report = /^\/moderation\/(\d+)(\/chat)?$/.exec(path);
    if (report?.[2]) return json({ chat: { reportId: 11, more: false, messages: [{ id: 1, from: 'reporter', text: 'Hi! Seen Night Ferry?', at: ago(1) }, { id: 2, from: 'reported', text: 'Click this link now', at: ago(0.9) }] } });
    if (report) { const one = state.reports.find(each => each.id === Number(report[1])); one.status = body.status; return json({ item: one }); }
    if (path === '/verifications') return json({ people: state.tt.filter(one => one.verification === 'pending').map(one => card(one.id)) });
    const user = /^\/users\/([\w-]+)\/(\w+)$/.exec(path);
    if (user) { const one = state.tt.find(each => each.id === user[1]); if (user[2] === 'suspension') one.suspended = body.suspended; if (user[2] === 'photo') one.photoUrl = null; if (user[2] === 'verification') one.verification = body.status; if (user[2] === 'plus') one.plusUntil = body.days ? ago(-body.days) : null; return json({ user: one }); }
    if (path === '/platform') { if (method === 'PATCH') { Object.assign(state.platform, body); if (body.datingOpen !== undefined) state.platform.datingLaunched = body.datingOpen; } return json({ platform: state.platform }); }
    if (path === '/platform/country') return json({ country: { name: query.get('name'), maleCount: 10, femaleCount: 8, open: false } });
    if (path === '/feedback') return json({ items: state.feedback.filter(one => one.status === query.get('status')) });
    if (path.startsWith('/feedback/')) { state.feedback[0].status = body.status; return json({ ok: true }); }
    if (path === '/announcements') return json({ ready: true, people: 2, phones: 2, browsers: 1, list: [{ id: LENA, name: 'Lena Varma', phones: 1, browsers: 1 }, { id: TOM, name: 'Tom Okoro', phones: 1, browsers: 0 }], history: state.sent.tt });
    if (path === '/announcements/test') return json({ announcement: sentAs('tt', 'test', { title: body.title, body: body.body }, 1) });
    if (path === '/announcements/send') return json({ announcement: sentAs('tt', 'everyone', { title: body.title, body: body.body }, body.people) });
    if (path === '/insights') return json({ insights: { matching: { findings: ['Too few matches to compare scores yet.'], rows: [] }, daily: { findings: ['8 in 10 who open the day’s ten answer them all.'], opened: 60, answeredAll: 80, averageAnswered: 8.9, histogram: [{ answered: 10, days: 48, share: 80 }, { answered: 4, days: 12, share: 20 }] }, funnel: { findings: [], steps: [{ label: 'Signed up', count: 27, share: 100 }, { label: 'Answered ten films', count: 21, share: 78 }], returnedAfter7Days: 52, joinedOver7DaysAgo: 21 }, unseenFilms: [], searches: { lookups: 40, foundNothing: 3, recentNothing: [{ term: 'Lantern Street' }] }, activity: {}, safety: {} } });
    return no(404, 'NOT_FOUND', 'Not found');
  }

  // ---- Wayfare ----
  function rpc(name, body) {
    const one = state.wf.find(each => each.id === body.p_user);
    const bad = (message, code = '22023') => json({ message, code }, 400);
    if (name === 'is_admin') return json(state.admin);
    if (!state.admin) return bad('Admins only', '42501');
    if (name === 'admin_overview') return json({ users_total: 64, users_new_7d: 5, active_devices_1d: 11, active_devices_7d: 31, active_devices_30d: 50, journeys_total: 120, moments_total: 2310, moments_new_7d: 140, photos_total: 8123, voice_total: 77, shared_journeys: 9, story_links: 6, errors_7d: 2, feedback_open: state.wfFeedback.filter(each => !each.handled_at).length, reports_open: state.wfReports.filter(each => each.status === 'open').length, signups_by_day: many(30).map((day, i) => ({ day, count: i % 4 })), active_by_day: many(30).map((day, i) => ({ day, count: 6 + (i * 7) % 9 })), retention: [{ week: ago(14), new: 8, back: 3 }], events_7d: [{ name: 'moment_added', count: 140 }], versions_7d: [{ version: '1.0.0', platform: 'android', devices: 30 }] });
    if (name === 'admin_people') { const q = (body.p_search || '').replace(/^@/, '').toLowerCase(); const hits = state.wf.filter(each => `${each.username} ${each.name} ${each.email}`.toLowerCase().includes(q) && (body.p_filter === 'suspended' ? each.suspended : true)); return json({ total: hits.length, people: hits.map(each => ({ id: each.id, username: each.username, name: each.name, email: each.email, avatar: each.avatar, joined: each.joined, last_active: each.last_active, suspended: each.suspended, is_admin: each.is_admin, journeys: 7 })) }); }
    if (name === 'admin_person') return one ? json(wfPerson(one)) : bad('No such user', 'P0002');
    if (name === 'admin_person_edit') { if (body.p_username === 'owner') return bad('Somebody has this username already', '23505'); if (body.p_username) one.username = body.p_username; if (body.p_name !== undefined) one.name = body.p_name; if (body.p_bio !== undefined) one.bio = body.p_bio; return json(wfPerson(one)); }
    if (name === 'admin_person_picture_off') { one.avatar = null; return json(wfPerson(one)); }
    if (name === 'admin_person_stop_links') { one.links = 0; return json({ person: wfPerson(one), share_ids: ['link-one-1', 'link-two-2'] }); }
    if (name === 'admin_person_sign_out') { one.sessions = 0; return json(wfPerson(one)); }
    if (name === 'admin_set_suspended') { one.suspended = body.p_suspended; return json(null); }
    if (name === 'admin_reports_full') return json(state.wfReports.filter(each => body.p_status === 'all' || each.status === 'open').map(each => ({ ...each, target: NIA, reporter: { id: ME, username: 'owner', name: 'The Owner' }, reported: { id: NIA, username: 'nia.walks', name: 'Nia Roy', avatar: null, suspended: state.wf[0].suspended, reports: 1 } })));
    if (name === 'admin_hide_reported') { state.wfReports[0].hidden = body.p_hidden; return json(null); }
    if (name === 'admin_report_set') { state.wfReports[0].status = body.p_status; return json(null); }
    if (name === 'admin_disable_story') return body.p_share_id === 'abcdefgh12' ? json('A trip') : bad('No story with that link', 'P0002');
    if (name === 'admin_feedback') return json(state.wfFeedback.filter(each => !body.p_open_only || !each.handled_at));
    if (name === 'admin_feedback_mark') { state.wfFeedback[0].handled_at = body.p_handled ? ago(0) : null; return json(null); }
    if (name === 'admin_errors') return json([{ name: 'RouteTimeout', occurrences: 2, devices: 1, last_seen: ago(1), sample: 'Took longer than 20 s', versions: '1.0.0' }]);
    if (name === 'admin_push_overview') return json({ people: 1, phones: 1, browsers: 0, mine: 1, list: [{ name: 'Nia Roy', username: 'nia.walks', phones: 1, browsers: 0 }], history: state.sent.wf });
    if (name === 'current_announcement') return json(state.banner ? [state.banner] : []);
    if (name === 'admin_announce') { state.banner = { message: body.p_message, tone: body.p_tone }; return json(1); }
    if (name === 'admin_announce_clear') { state.banner = null; return json(null); }
    if (name === 'admin_log_list') return json([{ id: 2, action: 'person_edit', target: NIA, details: { fields: ['name'] }, at: ago(0.1) }, { id: 1, action: 'person_view', target: NIA, details: {}, at: ago(0.2) }]);
    return json({ code: 'PGRST202', message: `Could not find the function public.${name}` }, 404);
  }
  function wayfare(method, url, body, pass) {
    if (url.pathname === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'password' && body.password !== 'right') return json({ msg: 'Invalid login credentials' }, 400);
      if (url.searchParams.get('grant_type') === 'refresh_token' && body.refresh_token !== `again-${state.passes}`) return json({ msg: 'Invalid Refresh Token' }, 400);
      state.passes += 1; state.expired = false;
      return json({ access_token: `pass-${state.passes}`, refresh_token: `again-${state.passes}`, expires_in: 3600, user: { id: ME, email: 'owner@example.com' } });
    }
    if (url.pathname === '/auth/v1/logout') return { status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' };
    if (url.pathname.startsWith('/rest/v1/rpc/')) return rpc(url.pathname.split('/').pop(), body || {});
    if (url.pathname.startsWith('/storage/v1/object/public/')) return { status: 200, contentType: 'image/svg+xml', body: picture(200, 200, '#5b4b8a', 'N') };
    if (url.pathname.startsWith('/storage/v1/object/')) return json(body.prefixes.map(name => ({ name })));
    if (url.pathname === '/functions/v1/remove-account') { const one = state.wf.find(each => each.id === body.user); if (body.username.replace(/^@/, '') !== one.username) return json({ error: 'What you typed isn’t this person’s username' }, 400); state.wf = state.wf.filter(each => each !== one); return json({ removed: true, files: 612 }); }
    if (url.pathname === '/functions/v1/announce') return json({ sent: body.action === 'check' ? state.sent.wf[0] : sentAs('wf', body.action, { title: body.title, body: body.body }, 1) });
    return json({ message: 'No such thing' }, 404);
  }

  /** Answers a request of the page's. `route`: Playwright's. */
  async function answer(route) {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' } });
    if (/image\.tmdb\.org|media-amazon/.test(url.host) || url.pathname.startsWith('/p/')) { const i = Number(/(\d+)\.\w+$/.exec(url.pathname)?.[1] || 0); return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: url.pathname.includes('face') ? picture(300, 300, '#934b6b', 'L') : picture(200, 300, COLOURS[i % COLOURS.length], url.host.includes('supabase') ? TITLES[i] : '') }); }
    const body = request.postData() ? JSON.parse(request.postData()) : null, pass = request.headers().authorization || '';
    const isPublic = url.pathname.startsWith('/auth/') || url.pathname.includes('/object/public/');
    calls.push({ method, path: url.pathname + url.search, body, pass });
    if (!isPublic && (state.expired || pass !== `Bearer pass-${state.passes}`)) return route.fulfill(json({ message: 'JWT expired', code: 'PGRST301' }, 401));
    if (state.slow) await new Promise(done => setTimeout(done, state.slow));
    return route.fulfill(url.href.startsWith(TT) ? twoTickets(method, url, body) : wayfare(method, url, body, pass));
  }
  return { state, calls, answer };
}
