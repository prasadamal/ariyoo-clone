// Control: one page for the owner, for TwoTickets and Wayfare. This file signs in, draws the menu and opens the screens.
import { appTag, button, chip, dayChart, el, field, icon, into, many, note, num, poster, searchBox, section, tiles, toast } from './ui.js';
import { Problem, backFromGoogle, goToGoogle, isSignedIn, myEmail, signInWithPassword, signOut, tt, wf, whenSignedOut } from './cloud.js';
import { findIn, peopleScreen, personRow, personScreen } from './people.js';
import { addFilmScreen, dayScreen, filmRow, filmScreen, filmsScreen } from './films.js';
import { partly, reportsScreen } from './reports.js';
import { feedbackScreen, messagesScreen } from './talk.js';
import { errorsScreen, numbersScreen } from './numbers.js';
import { logScreen, settingsScreen } from './settings.js';

const app = document.getElementById('app');

// ---- What waits, shown on the menu and on the first page -----------------------------------------------------------------------
const counts = { tt: null, wf: null };
let badges = () => {};
const waiting = () => ({ reports: (counts.tt?.reports || 0) + (counts.tt?.badges || 0) + (counts.wf?.reports_open || 0), feedback: (counts.tt?.feedback || 0) + (counts.wf?.feedback_open || 0), errors: counts.wf?.errors_7d || 0 });
async function refreshCounts() {
  const both = await Promise.allSettled([tt('/overview').then(got => got.overview), wf('admin_overview')]);
  if (both[0].status === 'fulfilled') counts.tt = both[0].value;
  if (both[1].status === 'fulfilled') counts.wf = both[1].value;
  badges();
  return both.flatMap((one, i) => (one.status === 'rejected' ? [{ app: ['tt', 'wf'][i], message: one.reason.message }] : []));
}

// ---- The first page ------------------------------------------------------------------------------------------------------------
function homeScreen(box) {
  const found = el('div', { class: 'stack' }), rest = el('div', { class: 'stack' }, note('Loading…'));
  let asked = 0;
  const look = async q => {
    const mine = ++asked;
    rest.hidden = Boolean(q);
    if (!q) return found.replaceChildren();
    if (!found.children.length) found.replaceChildren(note('Looking…'));
    const got = await Promise.allSettled([findIn.tt(q, 'all', 0), findIn.wf(q, 'all', 0), tt(`/films?${new URLSearchParams({ q })}`)]);
    if (mine !== asked) return;
    const part = (title, where, one, draw) => {
      if (one.status === 'rejected') return [el('h2', {}, title), el('p', { class: 'muted', text: one.reason.message })];
      const items = one.value.items || one.value.films;
      return items.length ? [el('h2', {}, title), ...items.slice(0, 5).map(draw), items.length > 5 && el('a', { class: 'all', href: where, text: `All ${num(one.value.total)}` })] : [];
    };
    const cards = [part(appTag('tt'), `#/people?app=tt&q=${encodeURIComponent(q)}`, got[0], one => personRow(one)), part(appTag('wf'), `#/people?app=wf&q=${encodeURIComponent(q)}`, got[1], one => personRow(one)), part('Films', `#/films?q=${encodeURIComponent(q)}`, got[2], one => filmRow(one))].filter(one => one.length);
    found.replaceChildren(...(cards.length ? cards.map(one => el('section', { class: 'card list-card' }, ...one)) : [note(`No person and no film fits “${q}”.`)]));
  };
  const line = (href, glyph, text, n, kind) => n > 0 && el('a', { class: 'line', href }, icon(glyph), el('b', { class: 'grow', text }), chip(num(n), kind), icon('next'));
  const draw = problems => {
    const t = counts.tt, w = counts.wf;
    const rows = [line('#/reports', 'flag', t?.underage ? 'Reports, one about child safety' : 'Reports', (t?.reports || 0) + (w?.reports_open || 0), 'bad'), line('#/reports', 'check', 'People who want the Verified badge', t?.badges, 'warn'), line('#/feedback', 'chat', 'Feedback to read', waiting().feedback, 'warn'), line('#/errors', 'stop', 'Errors in Wayfare this week', w?.errors_7d, '')].filter(Boolean);
    const ten = el('div', { class: 'strip' });
    tt('/days').then(({ days }) => ten.replaceChildren(...days[0].films.map(film => el('a', { href: '#/day', 'aria-label': film.title }, poster(film))))).catch(() => ten.remove());
    return [...partly(problems),
      el('section', { class: 'card list-card' }, el('h2', { text: 'Waiting for you' }), rows.length ? rows : el('div', { class: 'calm' }, icon('check'), el('p', { text: 'Nothing is waiting.' }))),
      t && section('', el('div', { class: 'split' }, el('h2', {}, appTag('tt')), el('a', { href: '#/numbers?app=tt', text: 'All numbers' })), tiles([[t.people, 'people'], [t.new_7d, 'new this week'], [t.active_1d, 'here today'], [t.played_today, 'played today']]), dayChart('New people', 'tt', t.by_day.map(one => ({ day: one.day, count: one.new })))),
      t && section('', el('div', { class: 'split' }, el('h2', { text: 'Today’s ten' }), el('a', { href: '#/day', text: 'Change' })), ten),
      w && section('', el('div', { class: 'split' }, el('h2', {}, appTag('wf')), el('a', { href: '#/numbers?app=wf', text: 'All numbers' })), tiles([[w.users_total, 'people'], [w.users_new_7d, 'new this week'], [w.active_devices_1d, 'phones today'], [w.journeys_total, 'journeys']]), dayChart('New people', 'wf', w.signups_by_day.slice(-14)))].filter(Boolean);
  };
  box.append(el('h1', { text: 'Home' }), searchBox('Find a person or a film', look), found, rest);
  into(rest, refreshCounts, draw);
}

// ---- Everything else -------------------------------------------------------------------------------------------------------------
const MORE = [['messages', 'bell', 'Messages', 'Notifications, and Wayfare’s banner'], ['feedback', 'chat', 'Feedback', 'What people wrote to you'], ['numbers', 'chart', 'Numbers', 'Both apps, in detail'], ['errors', 'stop', 'Errors', 'What went wrong on people’s phones'], ['log', 'clock', 'Log', 'What was done here'], ['settings', 'gear', 'Settings', 'Dating, and signing out']];
const moreScreen = box => box.append(el('h1', { text: 'More' }), el('section', { class: 'card list-card' }, MORE.map(([to, glyph, name, text]) => el('a', { class: 'line', href: `#/${to}` }, icon(glyph), el('span', { class: 'grow' }, el('b', { text: name }), el('small', { text })), icon('next')))));

const SCREENS = { home: homeScreen, people: peopleScreen, person: personScreen, films: filmsScreen, film: filmScreen, day: dayScreen, reports: reportsScreen, messages: messagesScreen, feedback: feedbackScreen, numbers: numbersScreen, errors: errorsScreen, log: logScreen, settings: settingsScreen, more: moreScreen };
/** Which button of the menu a screen belongs to: on a phone, and on a computer. */
const BELONGS = { person: 'people', film: 'films' };
const MENU = [['home', 'home', 'Home'], ['people', 'people', 'People'], ['films', 'film', 'Films'], ['reports', 'flag', 'Reports'], ['more', 'more', 'More']];

function shell() {
  const main = el('main', { id: 'main', tabindex: '-1' });
  const link = ([to, glyph, name], where) => el('a', { href: `#/${to}`, 'data-to': to, class: where }, icon(glyph), el('span', { text: name }), el('i', { class: 'count', hidden: true }));
  const nav = el('nav', { 'aria-label': 'Menu' }, el('p', { class: 'brand' }, 'Control'), MENU.map(one => [link(one, one[0] === 'more' ? 'phone-only' : ''), one[0] === 'films' && link(['day', 'day', 'The day’s ten'], 'wide-only')]), MORE.map(one => link(one, 'wide-only')), el('div', { class: 'who wide-only' }, el('small', { text: myEmail() }), button('Sign out', async () => { await signOut(); location.hash = ''; showSignIn(); }, { small: true })));
  app.replaceChildren(nav, main);
  let current = 'home';
  badges = () => {
    const n = waiting(), shown = { reports: n.reports, feedback: n.feedback, more: n.feedback };
    for (const one of nav.querySelectorAll('a')) { const count = one.querySelector('.count'), value = shown[one.dataset.to] || 0; count.hidden = !value; count.textContent = value > 99 ? '99+' : String(value); if (value) count.setAttribute('aria-label', `${value} waiting`); }
  };
  const open = () => {
    const [path, search = ''] = (location.hash.replace(/^#\/?/, '') || 'home').split('?');
    let [name, ...parts] = path.split('/').map(one => { try { return decodeURIComponent(one); } catch { return one; } });
    if (!Object.hasOwn(SCREENS, name)) [name, parts] = ['home', []];
    current = name;
    document.querySelectorAll('dialog').forEach(one => { one.close(); one.remove(); });
    const box = el('div', { class: 'screen' });
    main.replaceChildren(box);
    for (const one of nav.querySelectorAll('a')) {
      const to = one.dataset.to, here = to === (BELONGS[name] || name) || (name === 'day' && to === 'films' && !matchMedia('(min-width: 900px)').matches) || (to === 'more' && MORE.some(more => more[0] === name));
      if (here) one.setAttribute('aria-current', 'page'); else one.removeAttribute('aria-current');
    }
    const ask = { parts, query: new URLSearchParams(search), refreshCounts };
    (name === 'films' && parts[0] === 'add' ? addFilmScreen : SCREENS[name])(box, ask);
    document.title = `${box.querySelector('h1')?.textContent || 'Control'} · Control`;
    window.scrollTo(0, 0);
  };
  window.onhashchange = () => { history.replaceState({ in: true }, ''); open(); };
  badges();
  open();
  // The first page asks for these itself.
  if (current !== 'home') refreshCounts();
}

// ---- Signing in --------------------------------------------------------------------------------------------------------------------
function showSignIn(message = '') {
  window.onhashchange = null;
  const keep = el('input', { type: 'checkbox' }), says = el('p', { class: 'bad', role: 'alert', text: message });
  const email = el('input', { type: 'email', autocomplete: 'username', autocapitalize: 'none' }), password = el('input', { type: 'password', autocomplete: 'current-password' });
  const google = button('Continue with Google', async () => { says.textContent = ''; try { await goToGoogle(keep.checked); } catch (problem) { says.textContent = problem.message; } }, { kind: 'primary full', glyph: 'key' });
  const go = el('button', { type: 'submit', class: 'btn full', text: 'Sign in' });
  const byPassword = el('form', { class: 'stack', on: { submit: async event => {
    event.preventDefault();
    if (go.disabled) return;
    go.disabled = true; says.textContent = '';
    try { await signInWithPassword(email.value.trim(), password.value, keep.checked); await start(); }
    catch (problem) { says.textContent = problem.message; }
    finally { go.disabled = false; }
  } } }, field('Email', email), field('Password', password), go);
  document.title = 'Control';
  app.replaceChildren(el('main', { class: 'gate' }, el('h1', { text: 'Control' }), note('Private. Sign in with the owner’s Wayfare account.'), google, el('label', { class: 'tick' }, keep, el('span', {}, el('b', { text: 'Keep me signed in here' }), el('small', { text: 'Only on your own phone or computer.' }))), says, el('details', {}, el('summary', { text: 'With email and password' }), byPassword)));
}
const showNotAllowed = () => app.replaceChildren(el('main', { class: 'gate' }, el('h1', { text: 'Not for this account' }), note(`${myEmail()} isn’t on the list of admins, so nothing is shown.`), button('Sign in with another account', async () => { await signOut(); showSignIn(); }, { kind: 'primary full' })));

async function start() {
  whenSignedOut(showSignIn);
  try { await backFromGoogle(); } catch (problem) { return showSignIn(problem.message); }
  if (!isSignedIn()) return showSignIn();
  try {
    if (await wf('is_admin') !== true) return showNotAllowed();
  } catch (problem) {
    if (problem.status === 401 || !isSignedIn()) return showSignIn('Please sign in again.');
    return app.replaceChildren(el('main', { class: 'gate' }, el('h1', { text: 'Control' }), el('p', { class: 'bad', text: problem instanceof Problem ? problem.message : 'Something went wrong.' }), button('Try again', start, { kind: 'primary full' })));
  }
  shell();
}

// Never inside another site's page: somebody could lay their own buttons over these.
if (window.top !== window.self) app.replaceChildren(note('This page opens only by itself.'));
else {
  window.addEventListener('unhandledrejection', event => { if (event.reason instanceof Problem) { event.preventDefault(); toast(event.reason.message, { bad: true }); } });
  start();
}
