// What people reported in both apps, with who and what it is about, and what can be done about it.
import { ago, appTag, ask, button, chip, choose, el, face, icon, into, many, moment, note, picture, section, sheet, toast } from './ui.js';
import { tt, wf, wfPicture, wfRemoveFiles } from './cloud.js';
import { REASONS, SOON, urgency } from './words.js';

const KINDS = { profile: 'a person', post: 'a post', comment: 'a comment', message: 'a message', board_post: 'a notice', tip: 'a tip about a place' };

/** Reports of both apps as one list: [{ app, id, reason, details, at, state, closed, reporter, reported, words, hidden, kind }]. */
export async function readReports(all = false) {
  const both = await Promise.allSettled([tt(`/moderation/queue?status=${all ? 'all' : 'open'}`), wf('admin_reports_full', { p_status: all ? 'all' : 'open' })]);
  const films = both[0].status === 'fulfilled' ? both[0].value.items.map(item => ({
    app: 'tt', id: item.id, reason: item.report?.reason || 'other', details: item.report?.details, at: item.created_at, state: item.status, closed: ['resolved', 'dismissed'].includes(item.status),
    reporter: item.reporter && { id: item.reporter.id, name: item.reporter.name }, reported: item.reported && { ...item.reported, photo: item.reported.photoUrl }, words: item.reported?.bio, kind: 'profile'
  })) : [];
  const trips = both[1].status === 'fulfilled' ? both[1].value.map(one => ({
    app: 'wf', id: one.id, reason: one.reason, details: one.details, at: one.at, state: one.status, closed: one.status !== 'open', kind: one.type, words: one.words, hidden: one.hidden,
    reporter: one.reporter && { id: one.reporter.id, name: one.reporter.name || `@${one.reporter.username}` }, reported: one.reported && { ...one.reported, name: one.reported.name || `@${one.reported.username}`, photo: wfPicture(one.reported.avatar) }
  })) : [];
  const first = one => (one.closed ? 3 : urgency(one.reason));
  const items = [...films, ...trips].sort((a, b) => first(a) - first(b) || (all ? Date.parse(b.at) - Date.parse(a.at) : Date.parse(a.at) - Date.parse(b.at)));
  return { items, problems: both.flatMap((one, i) => (one.status === 'rejected' ? [{ app: ['tt', 'wf'][i], message: one.reason.message }] : [])) };
}
export const partly = problems => problems.map(one => el('div', { class: 'wrong', role: 'alert' }, appTag(one.app), el('p', { text: one.message })));

function reportCard(one, again) {
  const soon = one.closed ? 3 : urgency(one.reason), person = one.reported;
  const act = (work, said) => async () => { await work(); toast(said); await again(); };
  const close = (state, said) => act(() => (one.app === 'tt' ? tt(`/moderation/${one.id}`, { method: 'PATCH', body: { status: state } }) : wf('admin_report_set', { p_id: one.id, p_status: state })), said);
  const suspend = async () => {
    if (!await ask(`Suspend ${person.name}?`, 'They are signed out at once. Nothing is deleted, and you can lift it again. The report is closed as done.', { yes: 'Suspend', danger: true })) return;
    if (one.app === 'tt') { await tt(`/users/${person.id}/suspension`, { method: 'PATCH', body: { suspended: true, reason: `Report ${one.id}` } }); await tt(`/moderation/${one.id}`, { method: 'PATCH', body: { status: 'resolved' } }); }
    else { await wf('admin_set_suspended', { p_user: person.id, p_suspended: true }); await wf('admin_report_set', { p_id: one.id, p_status: 'actioned' }); }
    toast(`${person.name} is suspended.`);
    await again();
  };
  const photo = async () => { if (await ask(`Delete ${person.name}’s photo?`, 'It can’t be brought back. The account stays open.', { yes: 'Delete the photo', danger: true })) await act(() => tt(`/users/${person.id}/photo`, { method: 'DELETE' }), 'The photo is deleted.')(); };
  const chat = async () => {
    const { chat: got } = await tt(`/moderation/${one.id}/chat`);
    const names = { reported: person?.name || 'Reported', reporter: one.reporter?.name || 'Reporter' };
    sheet('Their chat', body => body.append(el('div', { class: 'chat' }, got.messages.length ? [got.more && note(`Only the newest ${got.messages.length} messages.`), ...got.messages.map(line => el('p', { class: line.from }, el('small', { text: `${names[line.from]} · ${moment(line.at)}` }), line.text))] : note('There is no chat between them.')), note('That you looked is written in the log.')));
  };
  return el('article', { class: soon === 0 ? 'card report urgent' : 'card report' },
    el('header', {}, appTag(one.app), soon < 2 && chip(SOON[soon], soon ? 'warn' : 'bad'), one.state === 'reviewing' && chip('Being looked at', 'warn'), one.closed && chip(one.state === 'dismissed' ? 'Nothing wrong' : 'Done', 'good'), el('small', { text: ago(one.at) })),
    el('h3', { text: REASONS[one.reason] || one.reason }),
    one.details && el('blockquote', { text: one.details }),
    el('p', { class: 'muted' }, one.reporter ? el('a', { href: `#/person/${one.app}/${one.reporter.id}`, text: one.reporter.name }) : 'Somebody who left', ` reported ${KINDS[one.kind] || one.kind}`),
    person ? el('a', { class: 'line inset', href: `#/person/${one.app}/${person.id}` }, face(person.photo, person.name), el('span', { class: 'grow' }, el('b', { text: [person.name, person.age].filter(Boolean).join(', ') }), person.reports > 0 && el('small', { text: `${many(person.reports, 'report')} about them so far` })), person.suspended && chip('Suspended', 'bad'), icon('next')) : note('The account is gone.'),
    one.words && el('div', { class: 'words' }, el('small', { text: one.kind === 'profile' ? 'About them' : 'What was written' }), el('p', { text: one.words })),
    el('div', { class: 'actions' },
      one.app === 'tt' && person?.photo && button('See the photo', () => { sheet('Photo', body => body.append(el('div', { class: 'bigpicture' }, picture(person.photo, note('It couldn’t be loaded.'))))); }, { small: true }),
      one.app === 'tt' && person && button('Their chat', chat, { small: true }),
      !one.closed && person && !person.suspended && button('Suspend', suspend, { kind: 'danger', small: true }),
      one.app === 'tt' && person?.photo && button('Delete photo', photo, { kind: 'danger', small: true }),
      one.app === 'wf' && one.hidden !== null && one.hidden !== undefined && button(one.hidden ? 'Show it again' : 'Hide it from everyone', act(() => wf('admin_hide_reported', { p_report: one.id, p_hidden: !one.hidden }), one.hidden ? 'It can be seen again.' : 'Nobody sees it any more.'), { small: true }),
      one.closed ? button('Open it again', close('open', 'The report is open again.'), { small: true })
        : [one.app === 'tt' && one.state === 'open' && button('Looking into it', close('reviewing', 'Marked.'), { small: true }), button('Done', close(one.app === 'tt' ? 'resolved' : 'actioned', 'The report is closed.'), { small: true, kind: 'primary' }), button('Nothing wrong', close('dismissed', 'The report is closed.'), { small: true })]));
}

function badgeCard(person, again) {
  const set = (status, said) => async () => { await tt(`/users/${person.id}/verification`, { method: 'PATCH', body: { status } }); toast(said); await again(); };
  return el('article', { class: 'card report' }, el('header', {}, appTag('tt'), chip('Wants the Verified badge', 'warn')),
    el('div', { class: 'badge' }, el('button', { type: 'button', class: 'plainbtn', 'aria-label': 'See the photo larger', on: { click: () => sheet('Photo', body => body.append(el('div', { class: 'bigpicture' }, picture(person.photoUrl, note('No photo.'))))) } }, face(person.photoUrl, person.name, 'big')),
      el('div', { class: 'grow' }, el('a', { href: `#/person/tt/${person.id}` }, el('b', { text: [person.name, person.age].filter(Boolean).join(', ') })), person.country && el('p', { class: 'muted', text: person.country }), person.bio && el('p', { text: `“${person.bio}”` }))),
    el('div', { class: 'actions' }, button('Give the badge', set('verified', 'The badge is given.'), { kind: 'primary', small: true }), button('Turn down', set('rejected', 'The request is turned down.'), { small: true })));
}

/** Turns a public journey link off at once, as somebody asked by email. */
function linkOff() {
  const link = el('input', { type: 'text', 'aria-label': 'The link', placeholder: 'Paste the link', autocapitalize: 'none', autocomplete: 'off' });
  const off = async () => {
    const raw = link.value.trim();
    let id = raw;
    try { const at = new URL(raw); id = at.searchParams.get('s') || at.searchParams.get('id') || raw; } catch { /* only its id */ }
    if (!/^[\w-]{8,80}$/.test(id)) throw new Error('Paste the whole link.');
    if (!await ask('Turn this link off?', 'Whoever opens it sees “not available”. The journey stays with its owner, who can share it again with a new link.', { yes: 'Turn it off', danger: true })) return;
    // Off already (pressed twice, or the owner stopped it): its picture may still be there.
    const title = await wf('admin_disable_story', { p_share_id: id }).catch(problem => { if (/No story with that link/.test(problem.message)) return null; throw problem; });
    const gone = await wfRemoveFiles('story-cards', [`${id}.jpg`]);
    if (!title && !gone?.length) throw new Error('There is no shared journey with that link.');
    link.value = '';
    toast(title ? 'The link is off.' : 'The link was off already. Its picture is gone now too.');
  };
  return section('A shared journey was reported by email?', note('Paste its link here. Intimate pictures, or somebody pretending to be another person: within 2 hours. Child safety: at once.'), el('div', { class: 'joined' }, link, button('Turn it off', off, { kind: 'danger' })));
}

export function reportsScreen(box, { refreshCounts }) {
  let all = false;
  const list = el('div', { class: 'stack' }, note('Loading…')), badges = el('div', { class: 'stack' });
  const again = async () => {
    refreshCounts();
    await Promise.all([
      into(list, () => readReports(all), ({ items, problems }) => [...partly(problems), ...(items.length ? items.map(one => reportCard(one, again)) : [el('div', { class: 'card calm' }, icon('check'), el('p', { text: all ? 'Nobody has reported anything yet.' : 'No report is waiting.' }))])]),
      tt('/verifications').then(({ people }) => badges.replaceChildren(...people.map(one => badgeCard(one, again)))).catch(() => badges.replaceChildren())
    ]);
  };
  box.append(el('h1', { text: 'Reports' }), note('Answer each within 24 hours. Nude photos, or somebody pretending to be another person: within 2 hours. Child safety: at once.'),
    choose([['open', 'Waiting'], ['all', 'All']], 'open', now => { all = now === 'all'; again(); }, 'Which reports'), list, badges, linkOff());
  again();
}
