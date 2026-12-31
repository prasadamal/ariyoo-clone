// The day an app is public on Google Play: the pages stop saying "coming soon" and "closed test"
// for it and link to the app instead. The App Store stays "coming soon": change that by hand when an iPhone app is out.
//
//   node tools/launch-day.mjs wayfare       Wayfare is public
//   node tools/launch-day.mjs twotickets    TwoTickets is public
//   node tools/launch-day.mjs meeting       meeting people has opened in TwoTickets
//
// It changes the pages here and nothing else. Then run the checks (README.md), look at the pages and merge.
// Each entry below says what a page reads before and after, so the launches can come in any order.
// tests/unit.test.mjs fails when one of these sentences was changed on its page only: change it here too.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, urlOf } from './pages.mjs';

export const STEPS = ['wayfare', 'twotickets', 'meeting'];
const play = app => `https://play.google.com/store/apps/details?id=app.ariyoo.${app}`;
const mail = subject => `mailto:support@ariyoo.app?subject=${subject}`;
const icon = drawing => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`;
const LETTER = icon('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>');
const DOWNLOAD = icon('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>');

// The last card on the home page: which test one can join, or a way to report a problem once both are over.
const card = on => (!on.wayfare ? ['Wayfare%20tester', 'Test Wayfare', '18+, Android: send your Google Play Gmail']
  : !on.twotickets ? ['TwoTickets%20Android%20tester', 'Test TwoTickets', '18+, Android: send your Google Play Gmail']
    : ['Problem', 'Report a problem', 'What happened, and on which phone']);

// The plate for a store: what the apps are doing there, and its name in big letters. Not a store's own badge: those are for
// apps one can install, and always lead to them.
const PHONE = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 9.2v5.2l4-2.6z"/></svg>`;
const plate = (says, store) => `<li class="store">${PHONE}<span><small>${says}</small> <strong>${store}</strong></span></li>`;

/** [page, how often the text stands there, the text when the steps in `on` are done] */
const TEXTS = [
  ['index.html', 2, on => (on.wayfare === on.twotickets
    ? `Wayfare, our travel companion, and TwoTickets, for people who love films, are ${on.wayfare ? 'on Google Play' : 'coming soon to Google Play and the App Store'};`
    : on.wayfare ? 'Wayfare, our travel companion, is on Google Play. TwoTickets, for people who love films, is coming soon;'
      : 'TwoTickets, for people who love films, is on Google Play. Wayfare, our travel companion, is coming soon;')],
  ['index.html', 1, on => plate(on.wayfare && on.twotickets ? 'Now on' : on.wayfare ? 'Wayfare is on' : on.twotickets ? 'TwoTickets is on' : 'Coming soon to', 'Google Play')],
  ['index.html', 1, on => (on.wayfare ? `<a class="btn btn-ghost" href="${play('wayfare')}">Install from Google Play</a>`
    : `<a class="btn btn-ghost" href="${mail('Wayfare%20tester')}">Become a tester</a>`)],
  ['index.html', 1, on => (on.wayfare && on.twotickets ? 'Two apps out, one for 2027.'
    : on.wayfare || on.twotickets ? 'One app out, one coming soon, one for 2027.' : 'Two apps coming soon, one for 2027.')],
  ['index.html', 1, on => `<span class="chip chip-live"><span class="dot"></span>${on.wayfare ? 'On Google Play' : 'Coming soon'}</span>`],
  ['index.html', 1, on => `<span class="chip"><span class="dot dot-green"></span>${on.twotickets ? 'On Google Play' : 'Coming soon'}</span>`],
  ['index.html', 1, on => `<p class="app-stores" data-app="wayfare">${on.wayfare ? 'Next: the App Store' : 'Google Play and App Store'}</p>`],
  ['index.html', 1, on => `<p class="app-stores" data-app="twotickets">${on.twotickets ? 'Next: the App Store' : 'Google Play and App Store'}</p>`],
  ['index.html', 1, on => (on.twotickets ? `<a class="btn btn-ghost" href="${play('twotickets')}">Install from Google Play</a>`
    : `<a class="btn btn-ghost" href="${mail('TwoTickets%20Android%20tester')}">Join the Android test</a>`)],
  ['index.html', 1, on => (on.meeting ? 'You can also meet people who love the same films.'
    : 'Meeting people who love the same films opens soon, and you can already count yourself in.')],
  ['index.html', 1, on => `<p>${on.wayfare ? 'A question about an app or your data' : 'Testing Wayfare, a question about your data'}, press, or working with us:`],
  ['index.html', 1, on => `<li><a href="${mail(card(on)[0])}"><span>${LETTER}</span><strong>${card(on)[1]}</strong><small>${card(on)[2]}</small></a></li>`],

  ['wayfare/index.html', 2, on => (on.wayfare ? 'Free on Google Play, without ads.' : 'Coming soon to Google Play and the App Store.')],
  ['wayfare/index.html', 1, on => plate(on.wayfare ? 'Now on' : 'Coming soon to', 'Google Play')],
  ['wayfare/index.html', 1, on => (on.wayfare ? `<a class="btn btn-light" href="${play('wayfare')}">Install from Google Play `
    : `<a class="btn btn-light" href="${mail('Wayfare%20tester')}">Become a tester `)],
  ['wayfare/index.html', 1, on => (on.wayfare ? `      <p class="eyebrow">Get the app</p>
      <h2 id="test-title">Take Wayfare on your next trip.</h2>
      <p>Wayfare is on Google Play, free and without ads. You need:</p>
      <ul class="checks" aria-label="What you need">
        <li>An Android phone</li>
        <li>To be 18 or older</li>
      </ul>
      <p>Does something not work, or do you miss something? Write to us: a person answers.</p>
      <a class="btn" href="${play('wayfare')}">${DOWNLOAD} Install from Google Play</a>` : `      <p class="eyebrow">Help us test</p>
      <h2 id="test-title">Try Wayfare before everyone else.</h2>
      <p>Wayfare is in a closed test on Google Play. You can join if:</p>
      <ul class="checks" aria-label="Who can join the test">
        <li>You live in India or in one of the few other countries the test is open in (just ask us)</li>
        <li>You are 18 or older</li>
        <li>You have an Android phone</li>
        <li>You email us your country and the Google account (Gmail) address you use on Google Play</li>
      </ul>
      <p>We add you to the test and send you a link to install it from Google Play.</p>
      <a class="btn" href="${mail('Wayfare%20tester')}">${LETTER} Ask to join the test</a>`)],
  ['wayfare/story/index.html', 1, on => (on.wayfare ? `<a href="${play('wayfare')}">Install Wayfare from Google Play</a>`
    : '<a href="/wayfare/">See Wayfare and how to join the test</a>')],
  ['wayfare/invite/index.html', 1, on => `Don't have Wayfare yet? ${on.wayfare ? `<a href="${play('wayfare')}" style="color:inherit">Install it from Google Play</a>` : 'Ask the friend who sent this for the app, install it'}, then tap this link again.`],

  ['support/index.html', 1, on => (on.wayfare
    ? `<details><summary>Where do I get Wayfare?</summary><p><a href="${play('wayfare')}">On Google Play</a>, for Android phones. It is free, and for people who are 18 or older.</p></details>`
    : `<details><summary>How do I join the Wayfare test?</summary><p>The test is open in India and a few other countries, to people who are 18 or older and have an Android phone. Email <a href="${mail('Wayfare%20tester')}">support@ariyoo.app</a> with your country and the Google account (Gmail) address you use on Google Play. We add you to the closed test and send you the install link.</p></details>`)],
  ['support/index.html', 1, on => (on.twotickets
    ? `<details><summary>Where do I get TwoTickets?</summary><p><a href="${play('twotickets')}">On Google Play</a>, for Android phones. On an iPhone or a computer, use the <a href="/twotickets/">web version</a>. TwoTickets is free, and for people who are 18 or older.</p></details>`
    : `<details><summary>How do I join the TwoTickets Android test?</summary><p>TwoTickets is open to film fans anywhere who are 18 or older and have an Android phone. Email <a href="${mail('TwoTickets%20Android%20tester')}">support@ariyoo.app</a> with the Google account (Gmail) address you use on Google Play. We add you to the closed test and send you the install link. On an iPhone or a computer, use the <a href="/twotickets/">web version</a> instead.</p></details>`)],
  ['support/index.html', 1, on => (on.wayfare && on.twotickets
    ? '<details open><summary>When do the iPhone apps come out?</summary><p>Wayfare and TwoTickets are coming soon to the App Store; for Android they are on Google Play.'
    : on.wayfare || on.twotickets
      ? `<details open><summary>When do the apps come out?</summary><p>${on.wayfare ? 'Wayfare' : 'TwoTickets'} is on Google Play. ${on.wayfare ? 'TwoTickets' : 'Wayfare'} is coming soon, and both are coming to the App Store.`
      : '<details open><summary>When do the apps come out?</summary><p>Wayfare and TwoTickets are coming soon to Google Play and the App Store.')],
];
export const PAGES = [...new Set(TEXTS.map(([page]) => page))];

/** The sentences of `TEXTS` that don't stand on their page as they should when the steps in `on` are done. */
export const missing = (files, on) => TEXTS.filter(([page, times, text]) => files[page].split(text(on)).length - 1 !== times)
  .map(([page, , text]) => `${page}: ${text(on).trim().slice(0, 110)}`);

/** Which steps the pages already show: the combination that fits them best. */
export function stepsDone(files) {
  const all = Array.from({ length: 2 ** STEPS.length }, (_, n) => Object.fromEntries(STEPS.map((step, i) => [step, Boolean(n & (1 << i))])));
  return all.sort((a, b) => missing(files, a).length - missing(files, b).length)[0];
}

/** The pages after one more step. */
export function launch(files, step) {
  const before = stepsDone(files);
  const after = { ...before, [step]: true };
  const changed = { ...files };
  for (const [page, , text] of TEXTS) changed[page] = changed[page].split(text(before)).join(text(after));
  return changed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const step = process.argv[2];
  const files = Object.fromEntries(PAGES.map(page => [page, readFileSync(join(root, page), 'utf8')]));
  const done = stepsDone(files);
  const wrong = missing(files, done);
  if (!STEPS.includes(step)) { console.error(`Which one? node tools/launch-day.mjs ${STEPS.join(' | ')}`); process.exit(1); }
  if (wrong.length) { console.error(`Nothing changed. These sentences read differently on their page than in this file:\n  ${wrong.join('\n  ')}`); process.exit(1); }
  if (done[step]) { console.log(`The pages already say so (${step}). Nothing changed.`); process.exit(0); }
  const after = launch(files, step);
  let sitemap = readFileSync(join(root, 'sitemap.xml'), 'utf8');
  for (const page of PAGES.filter(p => after[p] !== files[p])) {
    writeFileSync(join(root, page), after[page]);
    sitemap = sitemap.replace(new RegExp(`(<loc>https://ariyoo\\.app${urlOf(page)}</loc><lastmod>)[^<]+`), `$1${new Date().toISOString().slice(0, 10)}`);
    console.log(`Changed: ${page}`);
  }
  writeFileSync(join(root, 'sitemap.xml'), sitemap);
  console.log('Now run the checks, look at the pages and merge.');
  if (step === 'twotickets') console.log('TwoTickets\' web version still asks Google Search to leave it out: see "On launch day" in WHATS_LEFT.md.');
}
