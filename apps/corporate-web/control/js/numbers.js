// Numbers of both apps: how many, how often, and what goes wrong.
import { ago, button, choose, chip, day, dayChart, el, into, num, note, section, table, tiles } from './ui.js';
import { tt, wf } from './cloud.js';

const share = value => (value === null || value === undefined ? '–' : `${value}%`);

function twoTickets(place) {
  let days = 30;
  const top = el('div', { class: 'stack' }, note('Loading…')), more = el('div', { class: 'stack' }, note('Loading…'));
  place.replaceChildren(top, el('div', { class: 'split' }, el('h2', { text: 'What people do' }), choose([[7, '7 days'], [30, '30 days'], [90, '90 days']], days, now => { days = Number(now); draw(); }, 'Period')), more);
  into(top, () => tt('/overview'), ({ overview: o }) => [section('TwoTickets now', tiles([[o.people, 'people'], [o.new_7d, 'new this week'], [o.active_1d, 'here today'], [o.active_7d, 'here this week'], [o.played_today, 'played today'], [o.films, 'films'], [o.upcoming, 'not out yet'], [o.added, 'added later']])),
    section('The last two weeks', dayChart('New people', 'tt', o.by_day.map(one => ({ day: one.day, count: one.new }))), dayChart('People who played the day’s ten', 'tt', o.by_day.map(one => ({ day: one.day, count: one.played }))))]);
  const draw = () => { more.classList.add('stale'); return into(more, () => tt(`/insights?days=${days}`), ({ insights: i }) => {
    more.classList.remove('stale');
    const findings = [...i.matching.findings, ...i.daily.findings, ...i.funnel.findings];
    return [
      findings.length ? section('What the numbers say', el('ul', { class: 'dots' }, findings.map(text => el('li', { text })))) : '',
      section('The day’s ten', note(`${num(i.daily.opened)} opened · ${share(i.daily.answeredAll)} answered all ten · ${i.daily.averageAnswered ?? '–'} of 10 on average`), table([['Films answered', one => one.answered], ['Times', one => num(one.days), true], ['Share', one => share(one.share), true]], i.daily.histogram)),
      section('New people, step by step', table([['Step', one => one.label], ['People', one => num(one.count), true], ['Share', one => share(one.share), true]], i.funnel.steps), note(`${share(i.funnel.returnedAfter7Days)} came back after their first week (of ${num(i.funnel.joinedOver7DaysAgo)}).`)),
      section('Films most people haven’t seen', note('With five answers or more. A high share means: too rare for the daily ten.'), table([['Film', one => `${one.title} (${one.year})`], ['Answers', one => num(one.answers), true], ['Not seen', one => share(one.unseenShare), true]], i.unseenFilms, 'No film has five answers yet.')),
      section('Searches that found nothing', note(`${num(i.searches.foundNothing)} of ${num(i.searches.lookups)}. Films or spellings people expect: you can add them.`), el('div', { class: 'chips' }, i.searches.recentNothing.map(one => el('a', { class: 'chip', href: `#/films/add?q=${encodeURIComponent(one.term)}`, text: one.term })))),
      section('Matches by match score', table([['Score', one => one.band], ['Matches', one => num(one.matches), true], ['Both said hello', one => share(one.bothHellos), true], ['Real chat', one => share(one.realConversations), true], ['Blocked', one => share(one.blockedOrReported), true]], i.matching.rows, 'No matches yet.'))
    ].filter(Boolean);
  }); };
  draw();
}

function wayfare(place) {
  place.replaceChildren(note('Loading…'));
  into(place, () => wf('admin_overview'), o => [
    section('Wayfare now', tiles([[o.users_total, 'people'], [o.users_new_7d, 'new this week'], [o.active_devices_1d, 'phones today'], [o.active_devices_7d, 'phones this week'], [o.journeys_total, 'journeys'], [o.moments_total, 'moments'], [o.moments_new_7d, 'moments this week'], [o.photos_total, 'photos'], [o.voice_total, 'voice notes'], [o.shared_journeys, 'with trip partners'], [o.story_links, 'shared links'], [o.errors_7d, 'errors this week']])),
    section('The last 30 days', dayChart('New people', 'wf', o.signups_by_day), dayChart('Phones in use', 'wf', o.active_by_day)),
    section('Still here a week later', note('At least one in four should come back in their second week.'), table([['Week from', one => day(one.week)], ['New phones', one => num(one.new), true], ['Back', one => num(one.back), true], ['Share', one => { const p = one.new ? Math.round(100 * one.back / one.new) : 0; return chip(`${p}%`, p >= 25 ? 'good' : 'warn'); }, true]], o.retention || [])),
    section('What people did this week', table([['What', one => one.name.replace(/_/g, ' ')], ['Times', one => num(one.count), true]], o.events_7d || [])),
    section('Versions in use', table([['Version', one => one.version], ['On', one => one.platform], ['Phones', one => num(one.devices), true]], o.versions_7d || []))]);
}

export function numbersScreen(box, { query }) {
  const place = el('div', { class: 'stack' });
  const draw = app => (app === 'wf' ? wayfare(place) : twoTickets(place));
  const app = query.get('app') === 'wf' ? 'wf' : 'tt';
  box.append(el('h1', { text: 'Numbers' }), choose([['tt', 'TwoTickets'], ['wf', 'Wayfare']], app, draw, 'App'), place);
  draw(app);
}

/** Errors from people's phones, the same ones together. */
export function errorsScreen(box) {
  const place = el('div', { class: 'stack' }, note('Loading…'));
  const draw = days => into(place, () => wf('admin_errors', { p_days: Number(days) }), rows => (rows.length ? rows.map(one => el('article', { class: 'card report' }, el('header', {}, el('b', { text: one.name }), chip(`${num(one.occurrences)}×`, 'warn'), el('small', { text: ago(one.last_seen) })), el('pre', { text: one.sample || 'No details' }), el('small', { text: `${num(one.devices)} ${one.devices === 1 ? 'phone' : 'phones'} · versions ${one.versions || '–'}` }))) : note('No errors in this time.')));
  box.append(el('h1', { text: 'Errors in Wayfare' }), note('Only from people who share crash reports. Emails, numbers, links and file names are taken out on their phone.'), choose([['7', '7 days'], ['30', '30 days'], ['90', '90 days']], '7', draw, 'Period'), place, el('p', { class: 'muted small', text: 'TwoTickets’ errors are in Expo and in Google Play Console.' }));
  draw(7);
}
