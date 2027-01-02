// When dating opens in TwoTickets, the log of what was done here, and this page itself.
import { APPS, appTag, ask, button, chip, choose, day, el, field, into, moment, note, num, section, table, toast } from './ui.js';
import { myEmail, signOut, tt, wf } from './cloud.js';
import { list } from './words.js';

export function settingsScreen(box) {
  const dating = el('div', { class: 'stack' }, note('Loading…'));
  const draw = p => {
    const again = now => dating.replaceChildren(...draw(now));
    const save = async (body, said) => { again((await tt('/platform', { method: 'PATCH', body })).platform); toast(said); };
    const number = (label, value) => { const input = el('input', { type: 'number', inputmode: 'numeric', min: '1', max: '1000000', value: String(value) }); return { input, node: field(label, input), read: () => { const n = Number(input.value); if (!Number.isInteger(n) || n < 1) throw new Error(`${label}: a whole number from 1 up.`); return n; } }; };
    const men = number('Men needed', p.maleTarget), women = number('Women needed', p.femaleTarget), each = number('Men and women needed in one country', p.countryTarget);
    const open = el('input', { type: 'text', value: p.openCountries.join(', '), placeholder: 'India, Germany' }), country = el('input', { type: 'text', placeholder: 'India', 'aria-label': 'Country' }), found = el('div', {});
    const toggle = async () => {
      if (!await ask(p.datingLaunched ? 'Close dating for everyone?' : 'Open dating for everyone?', p.datingLaunched ? 'Nobody meets new people until you open it again. Matches there are stay.' : ['People who want to can meet each other from now on, in every country the app allows.', 'First change Google Play’s page, its category and the child-safety form. Your list “What’s left” has the steps.'], { yes: p.datingLaunched ? 'Close it' : 'Open it', danger: true })) return;
      await save({ datingOpen: !p.datingLaunched }, p.datingLaunched ? 'Dating is closed.' : 'Dating is open.');
    };
    return [el('div', { class: 'split' }, el('p', {}, chip(p.datingLaunched ? `Open${p.datingLaunchedAt ? ` since ${day(p.datingLaunchedAt)}` : ''}` : 'Not open yet', p.datingLaunched ? 'good' : 'warn'), p.closedByAdmin && !p.datingLaunched ? ' Closed by you' : ''), button(p.datingLaunched ? 'Close dating' : 'Open dating', toggle, { kind: 'danger', small: true })),
      table([['Registered', one => one[0]], ['Now', one => num(one[1]), true], ['Needed', one => one[2] && num(one[2]), true]], [['Men', p.maleCount, p.maleTarget], ['Women', p.femaleCount, p.femaleTarget], ['Others', p.otherCount, null]]),
      note('It opens by itself when both numbers are reached, unless you closed it by hand.'),
      el('div', { class: 'two' }, men.node, women.node), each.node, button('Save the numbers', () => save({ maleTarget: men.read(), femaleTarget: women.read(), countryTarget: each.read() }, 'Saved.'), { kind: 'full' }),
      field('Countries opened by hand', open, 'With commas between'), button('Save the countries', () => save({ openCountries: list(open.value) }, 'Saved.'), { kind: 'full' }),
      el('div', { class: 'joined' }, country, button('Look up a country', async () => { if (!country.value.trim()) throw new Error('Type a country.'); const { country: got } = await tt(`/platform/country?name=${encodeURIComponent(country.value.trim())}`); found.replaceChildren(note(`${got.name}: ${num(got.maleCount)} men, ${num(got.femaleCount)} women. ${got.open ? 'Open.' : 'Not open yet.'}`)); })), found];
  };
  into(dating, () => tt('/platform'), ({ platform }) => draw(platform));
  box.append(el('h1', { text: 'Settings' }), section('Dating in TwoTickets', dating),
    section('This page', el('p', {}, 'Signed in as ', el('b', { text: myEmail() })), note('Only accounts on the admin list get past the sign-in. The list is in Wayfare’s database, and both servers check it at every step, not this page.'), el('p', {}, el('a', { href: '#/log', text: 'What was done here' })),
      button('Sign out', async () => { await signOut(); location.hash = ''; location.reload(); }, { glyph: 'out', kind: 'full' })));
}

// ---- The log -----------------------------------------------------------------------------------------------------------------
const DID = {
  person_view: 'Looked at a person', person_edit: 'Changed a person’s details', person_sign_out: 'Signed a person out', person_delete: 'Deleted an account', person_remove: 'Deleted an account', person_picture_off: 'Deleted a picture', photo_remove: 'Deleted a photo', person_links_stop: 'Stopped shared links', person_suspend: 'Suspended a person', person_restore: 'Lifted a suspension',
  user_suspend: 'Suspended a person', user_unsuspend: 'Lifted a suspension', verification_update: 'Decided about a badge', plus_update: 'Changed Plus', report_status: 'Decided about a report', report_set: 'Decided about a report', report_chat_view: 'Opened a reported chat', reported_hide: 'Hid something reported', reported_show: 'Showed something again', link_stop: 'Turned a shared link off', feedback_done: 'Marked feedback as done', feedback_open: 'Opened feedback again',
  film_add: 'Added a film', film_edit: 'Changed a film', film_hide: 'Hid a film', film_show: 'Showed a film again', film_poster: 'Chose a poster', film_merge: 'Made two films one', year_list_hide: 'Took a film out of a Top 10 list', year_list_show: 'Put a film back into a Top 10 list', day_swap: 'Changed a day’s ten', day_reset: 'Let the app choose a day', platform_update: 'Changed the dating settings',
  banner: 'Showed a banner', banner_clear: 'Took the banner away', push_test: 'Sent a test message', push_everyone: 'Sent a message to everyone'
};
function entry(app, one) {
  const d = one.details || {};
  const where = app === 'wf' ? (one.action.startsWith('person_') ? `#/person/wf/${one.target}` : null) : one.type === 'user' && !/delete/.test(one.action) ? `#/person/tt/${one.target}` : one.type === 'film' ? `#/film/${one.target}` : one.type === 'day' ? '#/day' : null;
  const more = [d.title, d.fields && `(${d.fields.join(', ')})`, d.status, d.reason, d.days ? `${d.days} days` : ''].filter(Boolean).join(' ');
  return el('li', {}, where ? el('a', { href: where, text: DID[one.action] || one.action }) : el('b', { text: DID[one.action] || one.action }), more && ` ${more}`, el('small', { text: moment(one.at) }));
}
export function logScreen(box, { query }) {
  const place = el('section', { class: 'card' });
  const read = { tt: async before => tt(`/log${before ? `?before=${before}` : ''}`), wf: async before => { const entries = await wf('admin_log_list', { p_before: before || null }); return { entries, more: entries.length >= 30 }; } };
  const draw = app => {
    const shown = el('ul', { class: 'plain log' }), foot = el('div', { class: 'foot' });
    place.replaceChildren(el('h2', {}, appTag(app)), shown, foot);
    const next = before => into(foot, () => read[app](before), ({ entries, more }) => { shown.append(...entries.map(one => entry(app, one))); return !shown.children.length ? [note(`Nothing yet in ${APPS[app]}.`)] : more ? [button('Show more', () => next(entries[entries.length - 1].id), { kind: 'full' })] : []; });
    next(null);
  };
  const app = query.get('app') === 'wf' ? 'wf' : 'tt';
  box.append(el('h1', { text: 'What was done here' }), note('Every change, and every look at a person. It can’t be edited from here.'), choose([['tt', 'TwoTickets'], ['wf', 'Wayfare']], app, draw, 'App'), place);
  draw(app);
}
