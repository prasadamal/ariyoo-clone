// Checks every page's structure without a browser. Run: node --test tests/unit.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { launch, missing, PAGES, STEPS, stepsDone } from '../tools/launch-day.mjs';
import { htmlPages, root, urlOf } from '../tools/pages.mjs';

const EMAIL = 'support@ariyoo.app';
const read = p => readFileSync(join(root, p), 'utf8');
const MOVED = ['apps.html', 'company.html', 'careers.html', 'press.html', 'contact.html', 'trust.html', 'legal.html',
  // TwoTickets' web version was at /kando for a day; that address forwards to /twotickets/.
  'kando/index.html'];
// Pages the app opens for other people (a shared journey, live location, an invite): small web apps
// with their own look, so they have their own rules below.
const VIEWERS = ['wayfare/story/index.html', 'wayfare/live/index.html', 'wayfare/share/index.html', 'wayfare/invite/index.html',
  // The page the Play reviewer's QR code opens: hands the reviewer to the app's email sign-in.
  'wayfare/review/index.html',
  // Where Google sends people after signing in to Wayfare in the browser: hands them to the app.
  'wayfare/google/index.html',
  // anyrate's web version: an Expo web build (source in the anyrate repo), with its own look and scripts.
  'anyrate/index.html',
  // Adukku's web version: an Expo web build (source in the Forward repo, npm run build:web).
  'adukku/index.html',
  // TwoTickets' web version at /twotickets: an Expo web build (source in the letterboxd-dating-app repo,
  // mobile/: npm run build:web), one copy of its page per screen, plus the Google sign-in return page.
  ...htmlPages('twotickets'),
  // Wayfare in the browser at /wayfare/app: an Expo web build (source in apps/wayfare-mobile, npm run build:web), one
  // copy of its page per screen, plus the page that draws the maps.
  ...htmlPages('wayfare/app'),
  // Control: the owner's one page for both apps.
  'control/index.html',
  // Wayfare's admin page, for its owner.
  'wayfare/admin/index.html',
  // TwoTickets' admin page (source in the letterboxd-dating-app repo: npm run build:admin).
  'twotickets-admin/index.html'];
const pages = htmlPages().filter(p => !MOVED.includes(p) && !VIEWERS.includes(p));

test('the pages Google Play needs exist', () => {
  for (const url of ['/', '/wayfare/', '/wayfare/privacy/', '/wayfare/terms/', '/wayfare/delete-account/', '/support/', '/legal/']) {
    assert.ok(pages.some(p => urlOf(p) === url), `missing ${url}`);
  }
});

test('every page has a title, description, canonical address, one h1, the header and the footer', () => {
  for (const p of pages) {
    const h = read(p);
    assert.match(h, /<title>[^<]{5,}<\/title>/, p);
    assert.match(h, /<meta name="description" content="[^"]{20,}">/, p);
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, `${p}: one h1`);
    assert.match(h, /<header class="site-header">/, p);
    assert.match(h, /<footer class="site-footer">/, p);
    if (p === '404.html') assert.doesNotMatch(h, /rel="canonical"/, '404: no canonical address');
    else assert.ok(h.includes(`<link rel="canonical" href="https://ariyoo.app${urlOf(p)}">`), `${p}: canonical`);
  }
});

test('one contact address everywhere, and no old or placeholder ones', () => {
  for (const p of htmlPages()) {
    const h = read(p);
    if (!MOVED.includes(p) && !VIEWERS.includes(p)) assert.ok(h.includes(EMAIL), `${p}: shows ${EMAIL}`);
    assert.doesNotMatch(h, /amalprasadappu|@gmail\.com|@test\.com|example\.com|ariyoo-docs\.onrender\.com/, p);
  }
});

// Cloudflare sits in front of ariyoo.app and rewrites every email address it finds into a link that needs its
// own script to work. These markers tell it to leave the page alone, so the address works without scripts.
test('pages that show the address keep Cloudflare from hiding it', () => {
  for (const p of htmlPages()) {
    const h = read(p);
    if (MOVED.includes(p) || /^(anyrate|adukku|twotickets|wayfare\/app)\//.test(p) || !h.includes(EMAIL)) continue;
    assert.match(h, /<body[^>]*>\s*<!--email_off-->/, `${p}: starts with email_off`);
    assert.match(h, /<!--\/email_off-->\s*<\/body>/, `${p}: ends with /email_off`);
  }
});

// The only scripts on the site's own pages: the not-found page hands addresses of a screen in TwoTickets
// (/twotickets/chat/<id>) and in Wayfare (/wayfare/app/trip/<id>) to the app (open-link.js, from each web build).
const NOT_FOUND_SCRIPTS = ['/twotickets', '/wayfare/app'].map(app => `<script src="${app}/open-link.js" data-not-found></script>`);

test('nothing is loaded from other sites, and no scripts at all', () => {
  for (const p of pages) {
    const h = p === '404.html' ? NOT_FOUND_SCRIPTS.reduce((h, script) => h.replace(script, ''), read(p)) : read(p);
    assert.doesNotMatch(h, /<script/i, p);
    for (const [, ref] of h.matchAll(/\s(?:src|href)="(https?:[^"]+)"/g)) {
      // From launch day on, a page may link to one of our apps on Google Play.
      assert.ok(/^https:\/\/(ariyoo\.app\/|play\.google\.com\/store\/apps\/details\?id=app\.ariyoo\.[a-z]+$)/.test(ref), `${p}: outside link in src/href ${ref}`);
    }
  }
});

test('the home page names all three apps with their timing; only Wayfare has its own page', () => {
  // TwoTickets has only its policies here (copies of docs/legal in its own repo) and the account deletion page
  // Google Play links to, under /legal/twotickets/.
  const TWOTICKETS_POLICIES = ['legal/twotickets/privacy/index.html', 'legal/twotickets/terms/index.html', 'legal/twotickets/delete-account/index.html', 'legal/twotickets/child-safety/index.html'];
  const h = read('index.html');
  assert.match(h, /wayfare-mark[\s\S]*(Coming soon|On Google Play)<[\s\S]*Wayfare<\/h3>/);
  assert.match(h, /twotickets-mark[\s\S]*(Coming soon|On Google Play)<[\s\S]*TwoTickets<\/h3>[\s\S]*(Join the Android test|id=app\.ariyoo\.twotickets)/);
  assert.match(h, /Ariyoo[\s\S]*2027 · Our flagship/);
  assert.ok(!pages.some(p => /twotickets|ariyoo-app/.test(p) && !TWOTICKETS_POLICIES.includes(p)));
});

test('both stores stand at the top of the home page and Wayfare\'s page, before anything else', () => {
  const done = stepsDone(Object.fromEntries(PAGES.map(p => [p, read(p)])));
  for (const [p, out] of [['index.html', done.wayfare || done.twotickets], ['wayfare/index.html', done.wayfare]]) {
    const top = read(p).split('</section>')[0];
    const plates = [...top.matchAll(/<li class="store">[\s\S]*?<small>([^<]+)<\/small> <strong>([^<]+)<\/strong>/g)].map(m => `${m[1]} ${m[2]}`);
    assert.equal(plates.length, 2, p);
    if (!out) assert.equal(plates[0], 'Coming soon to Google Play', p);
    assert.equal(plates[1], 'Coming soon to App Store', p);
    // Not public yet: no link that looks as if one could install it there.
    assert.doesNotMatch(read(p), /apps\.apple\.com|itunes\.apple\.com/);
  }
});

test('the launch-day switch (tools/launch-day.mjs) fits the pages, in whatever order the launches come', () => {
  const now = Object.fromEntries(PAGES.map(p => [p, read(p)]));
  const done = stepsDone(now);
  assert.deepEqual(missing(now, done), [], 'these sentences were changed on their page only: change them in tools/launch-day.mjs too');
  const orders = left => (left.length ? left.flatMap(step => orders(left.filter(s => s !== step)).map(rest => [step, ...rest])) : [[]]);
  for (const order of orders(STEPS.filter(step => !done[step]))) {
    let files = now;
    for (const step of order) {
      const before = stepsDone(files);
      files = launch(files, step);
      assert.deepEqual(stepsDone(files), { ...before, [step]: true }, order.join(', '));
      assert.deepEqual(missing(files, stepsDone(files)), [], order.join(', '));
    }
    for (const p of PAGES) {
      assert.doesNotMatch(files[p], /closed test|tester|in testing|the (android )?test\b|opens soon/i, `${p}: once everything is out`);
      assert.doesNotMatch(files[p].replace(/<[^>]+>/g, ''), /coming soon( to)?\s+(on )?google play/i, `${p}: once everything is out`);
    }
  }
});

test('the Wayfare policies say who runs Wayfare and how to reach the Grievance Officer', () => {
  for (const p of ['wayfare/privacy/index.html', 'wayfare/terms/index.html', 'wayfare/delete-account/index.html']) {
    const h = read(p);
    assert.ok(h.includes('app.ariyoo.wayfare'), `${p}: app id`);
    assert.ok(h.includes(EMAIL), `${p}: contact`);
  }
  assert.match(read('wayfare/privacy/index.html'), /Grievance Officer[\s\S]*Data Protection Board of India/);
  assert.match(read('wayfare/delete-account/index.html'), /Delete account[\s\S]*What is deleted/);
});

test('the Wayfare policy names the minutes a stopped link can still show something, as the server sets them', () => {
  const policy = read('wayfare/privacy/index.html');
  const photos = readFileSync(new URL('../../../supabase/functions/story-photos/index.ts', import.meta.url), 'utf8');
  const picture = readFileSync(new URL('../../wayfare-mobile/src/lib/upload.ts', import.meta.url), 'utf8');
  assert.match(photos, /createSignedUrls\(paths, 600\)/);
  assert.match(picture, /'cache-control': '3600'/);
  assert.match(policy, /load its photos for up to ten more minutes, and the preview picture can be reached for up to an hour/);
});

test('the TwoTickets policies are on ariyoo.app and the site notice links to them', () => {
  const privacy = read('legal/twotickets/privacy/index.html'), terms = read('legal/twotickets/terms/index.html');
  assert.match(privacy, /Settings → Delete account[\s\S]*18\+/);
  assert.match(terms, /zero tolerance for objectionable content/);
  assert.match(terms, /Settings → Delete account/);
  assert.doesNotMatch(terms + privacy, /Profile → Delete account/);
  const notice = read('legal/index.html');
  assert.ok(notice.includes('href="/legal/twotickets/privacy/"') && notice.includes('href="/legal/twotickets/terms/"'));
  assert.doesNotMatch(notice, /onrender\.com/);
});

test('the not-found page hands TwoTickets and Wayfare screen addresses to the app', () => {
  for (const app of ['twotickets', 'wayfare/app']) {
    assert.ok(read('404.html').includes(`<script src="/${app}/open-link.js" data-not-found></script>`));
    assert.match(read(`${app}/open-link.js`), /data-not-found[\s\S]*\?go=/);
    assert.match(read(`${app}/index.html`), new RegExp(`<script src="/${app}/open-link\\.js"( defer)?></script>`));
  }
});

test('old addresses forward to the new pages', () => {
  for (const p of MOVED) assert.match(read(p), /<meta http-equiv="refresh" content="0; url=\/[a-z/-]*">/, p);
});

test('the site does not talk about how the apps are made (no AI wording)', () => {
  for (const p of htmlPages()) assert.doesNotMatch(read(p).replace(/AI-made images/g, ''), /\bAI\b|artificial intelligence|vibe ?cod/i, p);
});

test('the pages the app shares load everything from ariyoo.app', () => {
  for (const p of VIEWERS) {
    const h = read(p);
    assert.match(h, /<title>[^<]{5,}<\/title>/, p);
    for (const [, src] of h.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) assert.ok(src.startsWith(p.startsWith('anyrate/') ? '/anyrate/_expo/' : p.startsWith('adukku/') ? '/adukku/' : p.startsWith('twotickets/') ? '/twotickets/' : p.startsWith('wayfare/app/') ? '/wayfare/app/' : p.startsWith('control/') && src.startsWith('/control/') ? '/control/js/' : p.startsWith('twotickets-admin/') ? '/twotickets-admin/assets/' : '/wayfare/web/'), `${p}: script ${src}`);
    for (const [, href] of h.matchAll(/<link[^>]*\shref="([^"]+)"/g)) assert.ok(href.startsWith('/'), `${p}: loads ${href}`);
    for (const [, src] of h.matchAll(/\ssrc="(https?:[^"]+)"/g)) assert.fail(`${p}: loads ${src}`);
  }
});

test('the TwoTickets admin page stays out of search and talks only to the TwoTickets server', () => {
  const h = read('twotickets-admin/index.html');
  assert.match(h, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.match(h, /default-src 'none'; script-src 'self'[^"]*connect-src https:\/\/kounpkxjjkuoabbofgay\.supabase\.co;/);
  assert.doesNotMatch(read('sitemap.xml'), /twotickets-admin/);
  for (const p of pages) assert.doesNotMatch(read(p), /twotickets-admin/, p);
});

test('Control stays out of search, runs only its own code, and talks only to the two apps’ servers', () => {
  const h = read('control/index.html'), rules = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(h)[1];
  assert.match(h, /<meta name="robots" content="noindex, nofollow, noarchive">/);
  assert.match(h, /<meta name="referrer" content="no-referrer">/);
  for (const rule of ["default-src 'none'", "script-src 'self'", "base-uri 'none'", 'connect-src https://ujtylwimukufmbungnju.supabase.co https://kounpkxjjkuoabbofgay.supabase.co']) assert.ok(rules.split(';').some(one => one.trim() === rule), `${rule}: ${rules}`);
  assert.doesNotMatch(read('sitemap.xml'), /control/);
  for (const p of pages) assert.doesNotMatch(read(p), /["'(]\/control\//, p);
  // Words people wrote are put in as words, never as a page's code.
  for (const file of readdirSync(join(root, 'control/js'))) assert.doesNotMatch(read(`control/js/${file}`), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, file);
});

test('the Wayfare admin page stays out of search and talks only to the Wayfare server', () => {
  const h = read('wayfare/admin/index.html');
  assert.match(h, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.match(h, /default-src 'none';[^"]*connect-src https:\/\/ujtylwimukufmbungnju\.supabase\.co;/);
  assert.doesNotMatch(read('sitemap.xml'), /wayfare\/admin/);
  for (const p of pages) assert.doesNotMatch(read(p), /wayfare\/admin/, p);
});

for (const [name, app, icons] of [['TwoTickets', 'twotickets', 'Ionicons'], ['Wayfare', 'wayfare/app', 'MaterialCommunityIcons']]) {
  test(`the ${name} web version has every icon, font and picture its code asks for`, () => {
    // The repository ignores folders named build/, and the icon font sits in one: add the web version with
    // `git add -f`, or the site loses its icons.
    const dir = `${app}/_expo/static/js/web`;
    const code = readdirSync(join(root, dir)).filter(f => f.endsWith('.js')).map(f => read(`${dir}/${f}`)).join('\n');
    const files = [...new Set([...code.matchAll(new RegExp(`["'](/${app}/assets/[^"']+\\.(?:woff2|ttf|png|jpg|webp|svg|wasm))["']`, 'g'))].map(m => m[1]))];
    assert.ok(files.some(f => f.includes(icons)) && files.length > 10, `found ${files.length} files`);
    for (const f of files) assert.ok(existsSync(join(root, decodeURIComponent(f.slice(1)))), `missing ${f}`);
  });
}
