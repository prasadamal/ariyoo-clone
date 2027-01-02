// People in both apps: find somebody, see their account, and do what an admin may do with it.
import { APPS, ago, appTag, ask, button, choose, chip, day, el, face, facts, field, growing, icon, into, many, note, searchBox, section, sheet, tiles, toast, picture } from './ui.js';
import { myId, tt, wf, wfFunction, wfPicture, wfRemoveFiles } from './cloud.js';
import { REASONS, form, list } from './words.js';

const PAGE = 30;
const ttPeople = async (q, filter, page) => { const { people, total, more } = await tt(`/people?${new URLSearchParams({ q, filter, page })}`); return { items: people.map(one => ({ ...one, app: 'tt', photo: one.photoUrl, under: one.email })), total, more }; };
const wfPeople = async (q, filter, page) => {
  const { people, total } = await wf('admin_people', { p_search: q || null, p_filter: filter, p_limit: PAGE, p_offset: page * PAGE });
  return { items: people.map(one => ({ id: one.id, app: 'wf', name: one.name || (one.username ? `@${one.username}` : 'No name yet'), photo: wfPicture(one.avatar), under: [one.username && `@${one.username}`, one.email].filter(Boolean).join(' · '), joined: one.joined, lastActive: one.last_active, suspended: one.suspended, admin: one.is_admin, journeys: one.journeys })), total, more: (page + 1) * PAGE < total };
};
export const findIn = { tt: ttPeople, wf: wfPeople };

/** Somebody in a list. */
export const personRow = (one, { tag = false } = {}) => el('a', { class: 'line people', href: `#/person/${one.app}/${one.id}` }, face(one.photo, one.name),
  el('span', { class: 'grow' }, el('b', { text: one.name || 'No name' }), el('small', { text: one.under || '' }), el('small', { text: `Here ${ago(one.lastActive)} · joined ${day(one.joined)}` })),
  el('span', { class: 'end' }, tag && appTag(one.app), one.suspended && chip('Suspended', 'bad'), one.verification === 'pending' && chip('Badge?', 'warn'), one.admin && chip('Admin')), icon('next'));

const FILTERS = [['all', 'Everyone'], ['new', 'New this week'], ['active', 'Here this week'], ['suspended', 'Suspended']];
export function peopleScreen(box, { query }) {
  let q = query.get('q') || '', app = ['tt', 'wf'].includes(query.get('app')) ? query.get('app') : 'both', filter = query.get('filter') || 'all';
  const lists = el('div', { class: 'stack' });
  const draw = () => {
    history.replaceState(null, '', `#/people?${new URLSearchParams({ ...(q && { q }), ...(app !== 'both' && { app }), ...(filter !== 'all' && { filter }) })}`);
    lists.replaceChildren(...(app === 'both' ? ['tt', 'wf'] : [app]).map(one => {
      if (one === 'wf' && ['waiting', 'plus'].includes(filter)) return '';
      const list = growing(page => findIn[one](q, filter, page), person => personRow(person), { empty: q ? `Nobody in ${APPS[one]} fits “${q}”.` : 'Nobody here.' });
      list.again();
      return el('section', { class: 'card list-card' }, el('h2', {}, appTag(one)), list.node);
    }));
  };
  const box2 = el('select', { 'aria-label': 'Which people', on: { change: event => { filter = event.target.value; draw(); } } }, [...FILTERS, ['waiting', 'Waiting for the badge'], ['plus', 'With Plus']].map(([value, text]) => el('option', { value, text, selected: value === filter })));
  box.append(el('h1', { text: 'People' }), searchBox('Name, @username or email', now => { q = now; draw(); }, { value: q }),
    el('div', { class: 'row' }, choose([['both', 'Both apps'], ['tt', 'TwoTickets'], ['wf', 'Wayfare']], app, now => { app = now; draw(); }, 'App'), box2), lists);
  draw();
}

const SIGN_INS = { google: 'Google', email: 'Email and password', password: 'Email and password', apple: 'Apple' };
const signIns = list => (list || []).map(one => SIGN_INS[one] || one).join(', ');

/** The same email address in the other app, if there is one. */
async function otherApp(app, email) {
  if (!email) return null;
  const other = app === 'tt' ? 'wf' : 'tt';
  const { items } = await findIn[other](email, 'all', 0);
  return items.find(one => one.under.toLowerCase().split(' · ').includes(email.toLowerCase())) || null;
}

const reportList = reports => section('Reports about them', reports.length ? el('ul', { class: 'plain' }, reports.map(one => el('li', {}, el('b', { text: REASONS[one.reason] || one.reason }), one.details && el('p', { text: one.details }), el('small', { text: `${day(one.at)} · ${one.status}` })))) : note('None.'));

export function personScreen(box, { parts: [app, id] }) {
  if (!APPS[app] || !id) return void box.append(note('Nobody here.'));
  const place = el('div', { class: 'stack' }, note('Loading…'));
  box.append(el('a', { class: 'back', href: '#/people', on: { click: event => { if (history.state?.in) { event.preventDefault(); history.back(); } } } }, icon('back'), 'People'), place);
  const show = person => {
    place.replaceChildren(...(app === 'tt' ? ttPerson(person, show) : wfPerson(person, show)));
    const email = person.email;
    otherApp(app, email).then(one => { if (one && place.isConnected) place.querySelector('.also')?.replaceChildren(el('p', { class: 'muted', text: 'The same email address is here too:' }), personRow(one, { tag: true })); }).catch(() => {});
  };
  return into(place, () => (app === 'tt' ? tt(`/people/${id}`).then(got => got.person) : wf('admin_person', { p_user: id })), person => { queueMicrotask(() => show(person)); return []; });
}

const head = (app, person, photo, line, chips) => el('header', { class: 'person' }, photo ? el('button', { type: 'button', class: 'plainbtn', 'aria-label': 'See the picture larger', on: { click: () => sheet(person.name || 'Picture', body => body.append(el('div', { class: 'bigpicture' }, picture(photo, note('The picture couldn’t be loaded.')))) ) } }, face(photo, person.name, 'big')) : face(null, person.name, 'big'),
  el('div', { class: 'grow' }, appTag(app), el('h1', { text: person.name || 'No name yet' }), line && el('p', { class: 'muted', text: line }), el('div', { class: 'chips' }, chips)));

/** A change to somebody, then the account as it is now. */
const change = async (work, show, said) => { const got = await work(); if (got) show(got); toast(said); };

// ---- TwoTickets ------------------------------------------------------------------------------------------------------------
const MEETING = { off: 'Films only', friends: 'Film friends', dating: 'Dating' };
function ttPerson(person, show) {
  const path = `/people/${person.id}`, n = person.numbers;
  const again = () => tt(path).then(got => got.person);
  const plus = person.plusUntil && Date.parse(person.plusUntil) > Date.now();
  const gone = person.deleted;
  const suspend = async () => {
    if (person.suspended) { await tt(`/users/${person.id}/suspension`, { method: 'PATCH', body: { suspended: false, reason: 'Lifted in the admin app' } }); return change(again, show, `${person.name} can use TwoTickets again.`); }
    const reason = await ask(`Suspend ${person.name}?`, 'They are signed out at once and hidden from everyone. Nothing is deleted, and you can lift it here.', { yes: 'Suspend', danger: true, field: 'Why? (for your log)' });
    if (reason === false) return;
    await tt(`/users/${person.id}/suspension`, { method: 'PATCH', body: { suspended: true, ...(reason && { reason }) } });
    return change(again, show, `${person.name} is suspended.`);
  };
  const photoOff = async () => {
    if (!await ask(`Delete ${person.name}’s photo?`, 'It can’t be brought back. The account stays open, and a Verified badge goes with the photo.', { yes: 'Delete the photo', danger: true })) return;
    await tt(`/users/${person.id}/photo`, { method: 'DELETE' });
    return change(again, show, 'The photo is deleted.');
  };
  const signOut = async () => { if (await ask(`Sign ${person.name} out everywhere?`, 'On every phone and browser. They can sign in again.', { yes: 'Sign out everywhere' })) await change(() => tt(`${path}/sign-out`, { method: 'POST' }).then(got => got.person), show, 'Signed out everywhere.'); };
  const remove = async () => {
    const typed = await ask(`Delete ${person.name}’s account?`, ['This can’t be undone. Their films, lists, matches, chats and photo are gone for good.', `Type their name to confirm: ${person.name}`], { yes: 'Delete for good', danger: true, field: 'Their name', must: text => text.trim().toLowerCase() === person.name.trim().toLowerCase() });
    if (typed === false) return;
    await tt(path, { method: 'DELETE', body: { name: typed }, wait: 90000 });
    toast('The account is deleted.');
    location.hash = '#/people?app=tt';
  };
  const badge = async status => { await tt(`/users/${person.id}/verification`, { method: 'PATCH', body: { status } }); await change(again, show, status === 'verified' ? 'The badge is given.' : status === 'rejected' ? 'The request is turned down.' : 'The badge is taken away.'); };
  return [
    head('tt', person, person.photoUrl, [person.age, person.city, person.country].filter(Boolean).join(' · '), [person.suspended && chip('Suspended', 'bad'), gone && chip('Deleted', 'bad'), person.verification === 'verified' && chip('Verified', 'good'), person.verification === 'pending' && chip('Wants the badge', 'warn'), plus && chip(`Plus until ${day(person.plusUntil)}`)]),
    !gone && el('div', { class: 'actions' },
      button('Change details', () => editTt(person, show), { glyph: 'pencil' }),
      person.photoUrl && button('Delete photo', photoOff, { glyph: 'picture' }),
      button(plus ? 'Change Plus' : 'Give Plus', () => plusSheet(person, show, again), { glyph: 'star' }),
      person.verification === 'pending' ? [button('Give the badge', () => badge('verified'), { glyph: 'check' }), button('Turn down', () => badge('rejected'), { glyph: 'close' })] : person.verification === 'verified' && button('Take the badge away', async () => { if (await ask('Take the Verified badge away?', 'They can ask for it again.', { yes: 'Take it away' })) await badge('unverified'); }, { glyph: 'close' }),
      button('Sign out everywhere', signOut, { glyph: 'out' }),
      button(person.suspended ? 'Lift the suspension' : 'Suspend', suspend, { glyph: 'stop', kind: person.suspended ? '' : 'danger' }),
      button('Delete account', remove, { glyph: 'bin', kind: 'danger' })),
    el('div', { class: 'also' }),
    section('Account', facts([['Email', person.email && `${person.email}${person.emailConfirmed ? '' : ' (not confirmed)'}`], ['Signs in with', signIns(person.signsInWith)], ['Joined', day(person.joined)], ['Last here', ago(person.lastActive)], ['Uses it for', MEETING[person.meeting] || person.meeting], ['Gender', person.gender && person.gender[0].toUpperCase() + person.gender.slice(1)], ['Language', person.language], ['Invite code', person.inviteCode], ['User number', el('code', { text: person.id })]])),
    section('In numbers', tiles([[n.films, 'films answered'], [n.loved, 'loved'], [n.not_seen, 'not seen'], [person.streak?.now || 0, 'days in a row'], [n.diary, 'in the diary'], [n.watchlist, 'on the watchlist'], [n.friends, 'film friends'], [n.matches, 'matches'], [n.challenges, 'challenges'], [n.invited, 'people invited'], [n.devices, 'with notifications'], [n.sessions, 'places signed in']]),
      (n.blocked_by > 0 || n.blocked > 0) && note(`Blocked by ${many(n.blocked_by, 'person', 'people')}. Blocked ${many(n.blocked, 'person', 'people')}.`)),
    (person.bio || person.prompts?.length || person.hobbies?.length) ? section('What others see', person.bio && el('p', { text: `“${person.bio}”` }), (person.prompts || []).map(one => el('p', {}, el('small', { text: `${one.question} ` }), one.answer)), person.hobbies?.length ? el('div', { class: 'chips' }, person.hobbies.map(one => chip(one))) : '') : '',
    (person.loved?.length || person.hated?.length) ? section('Films', person.loved?.length && el('p', {}, el('small', { text: 'Loved lately: ' }), person.loved.map(one => `${one.title} (${one.year})`).join(', ')), person.hated?.length && el('p', {}, el('small', { text: 'Not for them: ' }), person.hated.map(one => `${one.title} (${one.year})`).join(', '))) : '',
    reportList(person.reports || []),
    note('Chats stay closed. Only the chat of a reported pair can be opened, from the report, and that is written in the log.')
  ].filter(Boolean);
}

function editTt(person, show) {
  const name = el('input', { type: 'text', maxlength: '60', value: person.name || '' }), bio = el('textarea', { rows: '4', maxlength: '280', value: person.bio || '' });
  const city = el('input', { type: 'text', maxlength: '80', value: person.city || '' }), country = el('input', { type: 'text', maxlength: '80', value: person.country || '' });
  const age = el('input', { type: 'number', min: '18', max: '100', inputmode: 'numeric', value: person.age ?? '' }), hobbies = el('input', { type: 'text', value: (person.hobbies || []).join(', ') });
  const read = () => {
    const out = {};
    if (!name.value.trim()) throw new Error('A name is needed.');
    if (name.value.trim() !== (person.name || '')) out.name = name.value.trim();
    if (bio.value.trim() !== (person.bio || '')) out.bio = bio.value.trim();
    if (city.value.trim() !== (person.city || '')) out.city = city.value.trim();
    if (country.value.trim() !== (person.country || '')) out.country = country.value.trim();
    if (age.value !== String(person.age ?? '')) { const years = age.value ? Number(age.value) : null; if (years !== null && !(years >= 18 && years <= 100)) throw new Error('The age has to be between 18 and 100.'); out.age = years; }
    if (list(hobbies.value).join() !== (person.hobbies || []).join()) out.hobbies = list(hobbies.value);
    return out;
  };
  form('Change details', [field('Name', name), field('About them', bio), el('div', { class: 'two' }, field('City', city), field('Country', country)), el('div', { class: 'two' }, field('Age', age), field('Hobbies', hobbies, 'With commas between'))], read,
    async changes => { show((await tt(`/people/${person.id}`, { method: 'PATCH', body: changes })).person); toast('Saved. They see it the next time the app opens.'); });
}

function plusSheet(person, show, again) {
  sheet('TwoTickets Plus', (body, own) => {
    const give = (days, said) => async () => { await tt(`/users/${person.id}/plus`, { method: 'PATCH', body: { days } }); own.close(); await change(again, show, said); };
    body.append(el('div', { class: 'stack' }, note(`For ${person.name}, from today. No money is taken.`), [[30, '30 days'], [90, '3 months'], [365, 'A year']].map(([days, text]) => button(text, give(days, `Plus given for ${text.toLowerCase()}.`), { kind: 'full' })), person.plusUntil && button('End it now', give(null, 'Plus has ended.'), { kind: 'danger full' })));
  });
}

// ---- Wayfare ---------------------------------------------------------------------------------------------------------------
function wfPerson(person, show) {
  const who = person.name || (person.username ? `@${person.username}` : 'this person'), n = person.numbers, me = { p_user: person.id };
  const mine = person.id === myId(), handle = person.username || person.name || person.id;
  const again = () => wf('admin_person', me);
  const suspend = async () => {
    if (!person.suspended && !await ask(`Suspend ${who}?`, 'They are signed out and can’t sign in until you lift it. Their journal is kept.', { yes: 'Suspend', danger: true })) return;
    await wf('admin_set_suspended', { ...me, p_suspended: !person.suspended });
    await change(again, show, person.suspended ? `${who} can sign in again.` : `${who} is suspended.`);
  };
  const pictureOff = async () => {
    if (!await ask('Take the picture off?', 'It is deleted and can’t be brought back. They can choose a new one.', { yes: 'Delete the picture', danger: true })) return;
    await wfRemoveFiles('avatars', [person.avatar]);
    await change(() => wf('admin_person_picture_off', me), show, 'The picture is gone.');
  };
  const linksOff = async () => {
    if (!await ask(`Stop ${many(n.shared_links, 'shared link')}?`, 'Whoever opens them sees “not available”. The journeys stay with them, and they can share again with a new link.', { yes: 'Stop the links', danger: true })) return;
    const { person: now, share_ids: ids } = await wf('admin_person_stop_links', me);
    show(now);
    await wfRemoveFiles('story-cards', ids.map(one => `${one}.jpg`));
    toast('The links are off, and their preview pictures are gone.');
  };
  const signOut = async () => { if (await ask(`Sign ${who} out everywhere?`, 'A phone that is open now notices within an hour. They can sign in again, and nothing in their journal is lost.', { yes: 'Sign out everywhere' })) await change(() => wf('admin_person_sign_out', me), show, 'Signed out everywhere.'); };
  const remove = async () => {
    const typed = await ask(`Delete ${who}’s account?`, ['This can’t be undone. Their journeys, photos, voice notes and shared links in the cloud are gone for good.', `Type this to confirm: ${handle}`], { yes: 'Delete for good', danger: true, field: person.username ? 'Their username' : 'The words above', must: text => text.trim().replace(/^@/, '').toLowerCase() === handle.toLowerCase() });
    if (typed === false) return;
    const { files } = await wfFunction('remove-account', { user: person.id, username: typed, reason: 'In the admin app' });
    toast(`The account and ${many(files, 'file')} are deleted.`);
    location.hash = '#/people?app=wf';
  };
  return [
    head('wf', { ...person, name: who }, wfPicture(person.avatar), [person.username && `@${person.username}`, person.country].filter(Boolean).join(' · '), [person.suspended && chip('Suspended', 'bad'), person.is_admin && chip('Admin')]),
    el('div', { class: 'actions' },
      button('Change details', () => editWf(person, show), { glyph: 'pencil' }),
      person.avatar && button('Delete picture', pictureOff, { glyph: 'picture' }),
      n.shared_links > 0 && button(`Stop ${many(n.shared_links, 'shared link')}`, linksOff, { glyph: 'link' }),
      !mine && button('Sign out everywhere', signOut, { glyph: 'out' }),
      !person.is_admin && button(person.suspended ? 'Lift the suspension' : 'Suspend', suspend, { glyph: 'stop', kind: person.suspended ? '' : 'danger' }),
      !person.is_admin && button('Delete account', remove, { glyph: 'bin', kind: 'danger' })),
    el('div', { class: 'also' }),
    section('Account', facts([['Email', person.email && `${person.email}${person.email_confirmed ? '' : ' (not confirmed)'}`], ['Signs in with', signIns(person.signs_in_with)], ['Joined', day(person.joined)], ['Last here', ago(person.last_active)], ['User number', el('code', { text: person.id })]])),
    section('In numbers', tiles([[n.journeys, 'journeys'], [n.moments, 'moments'], [n.photos, 'photos'], [n.voice, 'voice notes'], [n.joined_journeys, 'journeys of others'], [n.shared_links, 'shared links'], [n.devices, 'with notifications'], [n.sessions, 'places signed in']]),
      n.blocked_by > 0 && note(`Blocked by ${many(n.blocked_by, 'person', 'people')}.`)),
    person.bio && section('What others see', el('p', { text: `“${person.bio}”` })),
    reportList(person.reports || []),
    person.feedback?.length ? section('What they wrote to you', el('ul', { class: 'plain' }, person.feedback.map(one => el('li', {}, el('p', { text: one.message }), el('small', { text: `${day(one.at)}${one.handled ? ' · done' : ''}` }))))) : '',
    note('Their journeys stay closed, also to you: Wayfare’s privacy page promises that only they see their moments, photos and places. Here are only the numbers.')
  ].filter(Boolean);
}

function editWf(person, show) {
  const username = el('input', { type: 'text', maxlength: '25', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', value: person.username || '' }), name = el('input', { type: 'text', maxlength: '60', value: person.name || '' }), bio = el('textarea', { rows: '4', maxlength: '280', value: person.bio || '' });
  const read = () => {
    const out = {}, handle = username.value.trim().replace(/^@/, '').toLowerCase();
    if (handle !== (person.username || '')) { if (!/^[a-z0-9_.]{3,24}$/.test(handle)) throw new Error('A username has 3 to 24 letters, numbers, points or underscores.'); out.p_username = handle; }
    if (name.value.trim() !== (person.name || '')) out.p_name = name.value.trim();
    if (bio.value.trim() !== (person.bio || '')) out.p_bio = bio.value.trim();
    return out;
  };
  form('Change details', [field('Username', username, 'Their shared links keep working.'), field('Name', name), field('About them', bio)], read,
    async changes => { show(await wf('admin_person_edit', { p_user: person.id, ...changes })); toast('Saved.'); });
}
