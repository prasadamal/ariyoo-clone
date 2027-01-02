// Talking to people: notifications in both apps, Wayfare's banner, and what people wrote.
import { APPS, ago, appTag, ask, button, chip, choose, day, el, field, into, many, moment, note, section, toast } from './ui.js';
import { tt, wf, wfFunction } from './cloud.js';
import { partly } from './reports.js';

const ME = 'control-tt-me';
const sameWords = (a, b) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
const devices = one => [one.phones && many(one.phones, 'phone'), one.browsers && many(one.browsers, 'browser')].filter(Boolean).join(' and ');
const noKey = app => `Google refused it, because Expo has no working Firebase key for ${APPS[app]}. Add the key on expo.dev, then send it to yourself again.`;
const why = (app, errors) => [...new Set(Object.keys(errors).map(code => ({
  InvalidCredentials: noKey(app), MismatchSenderId: noKey(app), DeviceNotRegistered: `${APPS[app]} was removed or its notifications were turned off.`, WebPush404: 'Notifications were turned off in that browser.', WebPush410: 'Notifications were turned off in that browser.',
  RequestFailed: 'Expo didn’t answer in time, so it may or may not have arrived.', WebPushRequestFailed: 'The browser’s service didn’t answer in time, so it may or may not have arrived.'
}[code] || `Reason given: ${code}.`)))].join(' ');

/** What became of a message, in a sentence or two. */
export function outcome(app, one) {
  if (one.status === 'sending') return 'It stopped half way, so some people may not have it. It won’t be sent again.';
  const r = one.receipts || { ok: 0, refused: 0, waiting: one.tickets, errors: {} }, browsers = one.accepted - one.tickets, lost = one.refused + r.refused;
  return [r.ok ? `Google accepted it for ${many(r.ok, 'phone')}.` : '', r.waiting ? `On its way to ${many(r.waiting, 'phone')}.` : '', browsers > 0 ? `Sent to ${many(browsers, 'browser')}.` : '',
    lost ? `Not delivered to ${many(lost, 'device')}. ${why(app, { ...one.errors, ...r.errors })}` : ''].filter(Boolean).join(' ') || 'Nobody got it.';
}

/** The same four questions for both apps: who gets it, send to me, send to everyone, and ask how it went. */
const senders = {
  tt: {
    read: async () => { const got = await tt(`/announcements${localStorage.getItem(ME) ? `?me=${localStorage.getItem(ME)}` : ''}`); return { ...got, mine: got.list.some(one => one.id === localStorage.getItem(ME)), history: got.history.map(one => ({ ...one, at: one.createdAt })) }; },
    me: words => tt('/announcements/test', { method: 'POST', body: { ...words, personId: localStorage.getItem(ME) }, wait: 120000 }).then(got => got.announcement),
    all: (words, people) => tt('/announcements/send', { method: 'POST', body: { ...words, people }, wait: 150000 }).then(got => got.announcement),
    check: id => tt(`/announcements/${id}/check`, { method: 'POST' }).then(got => got.announcement)
  },
  wf: {
    read: async () => { const got = await wf('admin_push_overview'); return { ...got, ready: true, history: got.history.map(one => ({ ...one, at: one.created_at, canCheck: one.tickets > 0 && (one.receipts?.waiting ?? one.tickets) > 0 && Date.now() - Date.parse(one.created_at) < 86400000 })) }; },
    me: words => wfFunction('announce', { action: 'test', ...words }).then(got => got.sent),
    all: (words, people) => wfFunction('announce', { action: 'everyone', ...words, people }).then(got => got.sent),
    check: id => wfFunction('announce', { action: 'check', id }).then(got => got.sent)
  }
};
const nightInIndia = () => { const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(new Date())); return hour >= 22 || hour < 8; };

function notify(app) {
  const at = senders[app];
  const title = el('input', { type: 'text', maxlength: '60', placeholder: app === 'tt' ? 'e.g. Your 2026 in films is ready' : 'e.g. Video clips are here', 'aria-label': 'Title' }), words = el('textarea', { rows: '3', maxlength: '180', placeholder: 'One or two short sentences.', 'aria-label': 'Message' });
  const one = el('b'), two = el('span'), steps = el('div', { class: 'stack' }), says = el('p', { class: 'muted', role: 'status' }), past = el('div', { class: 'stack' });
  const typed = () => ({ title: title.value.trim(), body: words.value.trim() });
  let state = null;
  const draw = () => {
    one.textContent = title.value.trim() || 'Title'; two.textContent = words.value.trim() || 'Message';
    const now = typed(), written = now.title && now.body;
    const these = sent => sameWords(sent.title, now.title) && sameWords(sent.body, now.body);
    const tried = written && state.history.some(sent => sent.audience === 'test' && these(sent) && sent.arrived && Date.now() - Date.parse(sent.at) < 86400000);
    const before = written && state.history.find(sent => sent.audience === 'everyone' && sent.status !== 'failed' && these(sent));
    const toMe = button('1. Send it to me', () => send(() => at.me(now), 'To you: '), { kind: tried ? 'full' : 'primary full' });
    const toAll = button(`2. Send it to ${many(state.people, 'person', 'people')}`, everyone, { kind: tried && !before ? 'primary full' : 'full' });
    toMe.disabled = !written || !state.mine; toAll.disabled = !tried || Boolean(before) || !state.people;
    const who = app === 'tt' && el('select', { 'aria-label': 'Which one is you?', on: { change: async event => { localStorage.setItem(ME, event.target.value); await read(); } } }, el('option', { value: '', text: 'Which one is you?' }), state.list.map(person => el('option', { value: person.id, text: person.name, selected: person.id === localStorage.getItem(ME) })));
    steps.replaceChildren(...[who && field('You are', who, 'The test goes to this account’s phone.'), !state.mine && app === 'wf' && note('Switch on “News from Wayfare” in the app’s Settings first, signed in with this account.'), toMe, toAll,
      before ? note(`These words went to everyone on ${day(before.at)}. Change them to send again.`) : !tried && note('The second button opens once these exact words have reached your own phone.'),
      state.people ? el('details', {}, el('summary', { text: `Who gets it: ${many(state.people, 'person', 'people')}, ${devices(state)}` }), el('ul', { class: 'plain' }, state.list.map(person => el('li', {}, `${person.name} `, el('small', { text: devices(person) }))))) : note(app === 'wf' ? 'Nobody has “News from Wayfare” on yet.' : 'Nobody has notifications on yet.')].filter(Boolean));
    past.replaceChildren(...(state.history.length ? state.history.slice(0, 10).map(sent => el('div', { class: 'words' }, el('b', { text: sent.title }), el('p', { text: sent.body }), el('small', { text: `${moment(sent.at)} · ${sent.audience === 'test' ? 'only to you' : `to ${many(sent.people, 'person', 'people')}`} · ${outcome(app, sent)}` }), sent.canCheck && button('Ask Google how it went', () => send(() => at.check(sent.id), ''), { small: true }))) : [note('Nothing yet.')]));
  };
  async function read() { state = await at.read(); draw(); }
  async function send(work, label) {
    says.textContent = 'One moment…';
    let sent;
    try { sent = await work(); } catch (problem) { says.textContent = ''; await read().catch(() => {}); throw problem; }
    says.textContent = label + outcome(app, sent);
    await read();
    // Google usually answers within seconds.
    if (label && sent.tickets > 0 && !sent.receipts) for (const ms of [3000, 7000, 16000]) setTimeout(async () => { if (!says.isConnected) return; const now = await at.check(sent.id).catch(() => null); if (now && says.isConnected && says.textContent.startsWith(label)) { says.textContent = label + outcome(app, now); await read().catch(() => {}); } }, ms);
    return sent;
  }
  async function everyone() {
    await read();
    const now = typed(), last = state.history.find(sent => sent.audience === 'everyone' && sent.status !== 'failed');
    const days = last ? Math.floor((Date.now() - Date.parse(last.at)) / 86400000) : null;
    if (!await ask(`Send it to ${many(state.people, 'person', 'people')}?`, [`“${now.title}” ${now.body}`, `It can’t be taken back.${nightInIndia() ? ' It is between 10 at night and 8 in the morning in India, and phones ring now.' : ''}${days !== null && days < 7 ? ` The last one went out ${days ? `${many(days, 'day')} ago` : 'today'}.` : ''}`], { yes: 'Send it now', danger: true })) return;
    const sent = await send(() => at.all(now, state.people), 'To everyone: ');
    if (sent.status !== 'failed') { title.value = ''; words.value = ''; draw(); }
  }
  title.addEventListener('input', () => state && draw()); words.addEventListener('input', () => state && draw());
  const place = el('div', {}, note('Loading…'));
  into(place, async () => { state = await at.read(); }, () => {
    if (!state.ready) return note('Not switched on yet: the database still needs its table for messages.');
    draw();
    return el('div', { class: 'stack' }, field('Title', title, 'Up to 60 letters'), field('Message', words, 'Up to 180 letters'), el('div', { class: `phone ${app}`, 'aria-label': 'How it looks' }, el('small', { text: `${APPS[app]} · now` }), one, two), steps, says, el('h3', { text: 'Sent before' }), past);
  });
  return section('A notification', note('Your own words on people’s phones. Keep it for news that matters: people turn notifications off when there are many.'), place);
}

/** One short line at the top of Wayfare for everyone. */
function banner() {
  const place = el('div', {}, note('Loading…'));
  const draw = () => into(place, () => wf('current_announcement'), rows => {
    const now = (rows || [])[0];
    const words = el('textarea', { rows: '2', maxlength: '280', placeholder: 'e.g. Backups are slow today. Nothing is lost.', 'aria-label': 'Banner' });
    const tone = el('select', {}, el('option', { value: 'info', text: 'News' }), el('option', { value: 'warning', text: 'Careful' })), days = el('select', {}, [['', 'No end'], [1, '1 day'], [3, '3 days'], [7, 'A week'], [14, 'Two weeks']].map(([value, text]) => el('option', { value: String(value), text })));
    return el('div', { class: 'stack' }, now ? el('div', { class: 'words' }, el('small', { text: 'Showing now' }), el('p', { text: now.message }), button('Take it away', async () => { await wf('admin_announce_clear'); toast('The banner is gone.'); await draw(); }, { small: true })) : note('Nothing is showing.'),
      words, el('div', { class: 'two' }, field('Kind', tone), field('For', days)), button('Show it', async () => {
        if (!words.value.trim()) throw new Error('Write the banner first.');
        await wf('admin_announce', { p_message: words.value.trim(), p_tone: tone.value, p_days: days.value ? Number(days.value) : null });
        toast('The banner is showing.'); await draw();
      }, { kind: 'full' }));
  });
  draw();
  return section('A banner in the app', note('One short line at the top of Journeys for everyone, also without notifications. People can close it.'), place);
}

export function messagesScreen(box, { query }) {
  const place = el('div', { class: 'stack' });
  const draw = app => place.replaceChildren(...[notify(app), app === 'wf' && banner()].filter(Boolean));
  const app = query.get('app') === 'wf' ? 'wf' : 'tt';
  box.append(el('h1', { text: 'Messages' }), choose([['tt', 'TwoTickets'], ['wf', 'Wayfare']], app, draw, 'App'), place);
  draw(app);
}

// ---- What people wrote -------------------------------------------------------------------------------------------------------
export function feedbackScreen(box, { refreshCounts }) {
  let all = false;
  const place = el('div', { class: 'stack' }, note('Loading…'));
  const read = async () => {
    const both = await Promise.allSettled([Promise.all((all ? ['new', 'read', 'done'] : ['new', 'read']).map(status => tt(`/feedback?status=${status}`))).then(got => got.flatMap(one => one.items)), wf('admin_feedback', { p_open_only: !all })]);
    const items = [...(both[0].status === 'fulfilled' ? both[0].value.map(one => ({ app: 'tt', id: one.id, at: one.created_at, text: one.message, about: one.category, from: [one.platform, one.app_version].filter(Boolean).join(' '), done: one.status === 'done' })) : []),
      ...(both[1].status === 'fulfilled' ? both[1].value.map(one => ({ app: 'wf', id: one.id, at: one.created_at, text: one.message, who: one.username ? `@${one.username}` : 'Without an account', contact: one.contact, from: [one.platform, one.app_version].filter(Boolean).join(' '), done: Boolean(one.handled_at) })) : [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return { items, problems: both.flatMap((one, i) => (one.status === 'rejected' ? [{ app: ['tt', 'wf'][i], message: one.reason.message }] : [])) };
  };
  const draw = () => into(place, read, ({ items, problems }) => [...partly(problems), ...(items.length ? items.map(one => el('article', { class: 'card report' }, el('header', {}, appTag(one.app), one.about && chip(one.about), one.done && chip('Done', 'good'), el('small', { text: ago(one.at) })), el('p', { class: 'said', text: one.text }), el('small', { text: [one.who, one.contact && `Answer to: ${one.contact}`, one.from].filter(Boolean).join(' · ') }),
    el('div', { class: 'actions' }, button(one.done ? 'Not done yet' : 'Done', async () => { await (one.app === 'tt' ? tt(`/feedback/${one.id}`, { method: 'PATCH', body: { status: one.done ? 'new' : 'done' } }) : wf('admin_feedback_mark', { p_id: one.id, p_handled: !one.done })); refreshCounts(); await draw(); }, { small: true })))) : [note(all ? 'Nobody has written yet.' : 'Nothing to read.')])]);
  box.append(el('h1', { text: 'Feedback' }), choose([['open', 'To read'], ['all', 'All']], 'open', now => { all = now === 'all'; draw(); }, 'Which feedback'), place);
  draw();
}
