// End-to-end checks in a real browser.
//   node tools/serve.mjs &   then   SITE_URL=http://localhost:4000 node tests/e2e.mjs [screenshot-dir]
// Needs Playwright. BROWSER=firefox or webkit runs the same checks in Firefox or Safari's engine.
import { chromium, firefox, webkit } from 'playwright';

const SITE = process.env.SITE_URL || 'http://localhost:4000';
const EMAIL = 'support@ariyoo.app';
const shots = process.argv[2];
const PAGES = ['/', '/wayfare/', '/wayfare/privacy/', '/wayfare/terms/', '/wayfare/delete-account/', '/support/', '/legal/'];
const results = [];
const errors = [];
const check = (name, ok) => results.push([ok ? 'PASS' : 'FAIL', name]);
const slug = url => url.replace(/^\/|\/$/g, '').replace(/\//g, '-') || 'home';

const browser = await { chromium, firefox, webkit }[process.env.BROWSER || 'chromium'].launch();
const watch = page => {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400 && !/\/nope$/.test(r.url())) errors.push(`${r.status()} ${r.url()}`); });
  page.on('request', r => { if (!r.url().startsWith(SITE) && !r.url().startsWith('data:')) errors.push(`outside request: ${r.url()}`); });
};

for (const [label, viewport, scheme] of [['desk', { width: 1440, height: 900 }, 'light'], ['phone', { width: 390, height: 844 }, 'light'], ['dark', { width: 390, height: 844 }, 'dark']]) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: label === 'desk' ? 1 : 2 });
  const page = await ctx.newPage();
  watch(page);
  for (const url of PAGES) {
    await page.goto(SITE + url, { waitUntil: 'networkidle' });
    if (label === 'desk') {
      check(`${url}: one h1, header, footer, contact email`, (await page.locator('h1').count()) === 1 && (await page.locator('header.site-header').count()) === 1
        && (await page.locator('footer.site-footer').count()) === 1 && (await page.locator(`a[href^="mailto:${EMAIL}"]`).count()) >= 1);
      check(`${url}: every image has loaded`, await page.evaluate(() => [...document.images].every(i => i.loading === 'lazy' || (i.complete && i.naturalWidth > 0))));
    } else {
      check(`${label} ${url}: no sideways scrolling`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    }
    if (shots && (label !== 'dark' || url === '/' || url === '/wayfare/')) await page.screenshot({ path: `${shots}/${label}-${slug(url)}.png`, fullPage: true });
  }
  await ctx.close();
}

// Small phones, and phones whose owner reads with larger letters: nothing cut off, and both stores in full at the top.
// The letters are whichever the phone has: the last two rows stand for a wide kind.
for (const [width, text, wide] of [[320, 100], [360, 100], [360, 130], [390, 130], [320, 130, true], [390, 150, true]]) {
  const kind = `${width} wide, letters ${text}%${wide ? ' and a wide kind' : ''}`;
  const small = await browser.newContext({ viewport: { width, height: 760 } });
  const page = await small.newPage();
  watch(page);
  for (const url of ['/', '/wayfare/', '/support/']) {
    await page.goto(SITE + url, { waitUntil: 'load' });
    if (text !== 100) await page.addStyleTag({ content: `html { font-size: ${text}% } ${wide ? "* { font-family: 'DejaVu Sans', Verdana, sans-serif !important }" : ''}` });
    check(`${kind}, ${url}: no sideways scrolling`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    // The first section hides what leaves it, so words over the edge don't show as sideways scrolling.
    const cut = await page.evaluate(() => {
      const all = [], walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT), range = document.createRange();
      while (walk.nextNode()) {
        if (!walk.currentNode.textContent.trim() || walk.currentNode.parentElement.closest('.shots, table')) continue;
        range.selectNodeContents(walk.currentNode);
        if (range.getBoundingClientRect().right > window.innerWidth + 1) all.push(walk.currentNode.textContent.trim().slice(0, 40));
      }
      return all;
    });
    check(`${kind}, ${url}: every word is on the screen${cut.length ? ` (not: ${cut.join(' | ')})` : ''}`, cut.length === 0);
    if (url === '/support/') continue;
    const plates = await page.locator('main > section:first-child .store').evaluateAll(all => all.map(plate => {
      const box = plate.getBoundingClientRect();
      return box.right <= window.innerWidth && [...plate.querySelectorAll('small, strong')].every(words => words.getBoundingClientRect().right <= box.right - 6);
    }));
    check(`${kind}, ${url}: Google Play and App Store stand there in full`, plates.length === 2 && plates.every(Boolean));
  }
  await small.close();
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
watch(page);
await page.goto(SITE + '/');
await page.getByRole('link', { name: /Meet Wayfare/ }).click();
await page.waitForURL('**/wayfare/');
check('home: "Meet Wayfare" opens the Wayfare page', page.url().endsWith('/wayfare/'));
check('Wayfare page: header marks Wayfare as the current page', (await page.locator('.site-header a[aria-current="page"]').textContent()) === 'Wayfare');
check('Wayfare page: ten real screenshots', (await page.locator('.shots img').count()) === 10);
check('Wayfare page: links to privacy, terms, deletion and support', (await page.locator('.link-cards a').evaluateAll(as => as.map(a => a.getAttribute('href')).join(' '))) === '/wayfare/privacy/ /wayfare/terms/ /wayfare/delete-account/ /support/');
check('Wayfare page: tester email has a subject', (await page.locator(`a[href="mailto:${EMAIL}?subject=Wayfare%20tester"]`).count()) >= 2);
await page.goto(SITE + '/support/');
await page.getByText('How do I delete my account?').click();
check('support: a question opens to show its answer', await page.getByText('Without the app, see').isVisible());
await page.goto(SITE + '/wayfare/delete-account/');
check('delete-account page: steps in the app and by email', (await page.getByText('Delete forever').count()) >= 1 && (await page.getByText('Delete my Wayfare account').count()) >= 1);
await page.goto(SITE + '/wayfare/privacy/');
check('privacy page: names Cloudflare and Render for the website', (await page.getByText(/Render.*Cloudflare|Cloudflare.*Render/).count()) >= 1);
for (const [oldPage, target] of [['/apps.html', '/wayfare/'], ['/contact.html', '/support/'], ['/trust.html', '/wayfare/privacy/']]) {
  await page.goto(SITE + oldPage);
  await page.waitForURL(`**${target}`, { timeout: 5000 }).catch(() => {});
  check(`${oldPage} forwards to ${target}`, page.url().endsWith(target));
}
await page.goto(SITE + '/nope');
check('unknown address shows the 404 page', (await page.getByText("We couldn't find that page.").count()) === 1);
await page.goto(SITE + '/wayfare');
check('/wayfare without a slash still opens the Wayfare page', (await page.locator('h1').textContent()) === 'Your travel companion.');

// A journey's public page, with a stand-in for the Wayfare server.
const at = (d, h) => `2026-12-0${d}T0${h}:00:00Z`;
const storyData = {
  trip: { title: 'Fort Kochi', destination: 'Kochi, Kerala', starts_on: '2026-12-01', ends_on: '2026-12-03' },
  author: 'Asha',
  moments: [
    { recorded_at: at(1, 3), body: 'Chai by the nets <img src=x onerror="document.title=1">', mood: '😊 Great', place_name: 'Fort Kochi', photos: [] },
    { recorded_at: at(1, 4), body: '🎙 Voice note', mood: null, place_name: null, photos: [] },
    { recorded_at: at(1, 5), body: 'Rain again\n🎙 what I said out loud', mood: null, place_name: null, photos: [] },
    { recorded_at: at(2, 3), body: '💰', mood: null, place_name: null, photos: [] },
    { recorded_at: at(3, 3), body: '📷', mood: null, place_name: null, photos: ['p/one.png'] },
    { recorded_at: at(3, 4), body: '📍 Marine Drive', mood: null, place_name: 'Marine Drive', photos: [] },
  ],
};
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
// `photos`: what the server answers when the page asks for the photos' addresses, per try (1, 2, …).
const storyPage = async (answer, photos = () => ({ json: { urls: { 'p/one.png': 'https://ref.supabase.co/one.png' } } })) => {
  const visit = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await visit.newPage();
  p.on('pageerror', e => errors.push(`story: ${e.message}`));
  let tries = 0;
  await p.route('https://*.supabase.co/**', route => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (url.endsWith('/rpc/get_trip_story')) return route.fulfill({ json: answer, headers: CORS });
    if (url.endsWith('/story-photos')) return route.fulfill({ ...photos(++tries), headers: CORS });
    return route.fulfill({ contentType: 'image/png', body: PIXEL, headers: CORS });
  });
  await p.goto(SITE + '/wayfare/story/?s=AbCd1234EfGh');
  await p.locator('#story > *').first().waitFor({ timeout: 8000 }).catch(() => {}); // the photos are asked for before the words show
  await p.waitForTimeout(300);
  const said = { text: await p.evaluate(() => document.body.innerText), title: await p.title(), days: await p.locator('.day').count(), moments: await p.locator('.moment').count(), photos: await p.locator('.photos img').count() };
  if (shots && answer) await p.screenshot({ path: `${shots}/story.png`, fullPage: true });
  await visit.close();
  return said;
};
const story = await storyPage(storyData);
check('story page: the words, mood, place and photo of the journey show', /Chai by the nets/.test(story.text) && /Rain again/.test(story.text) && /Fort Kochi/.test(story.text) && story.photos === 1);
check('story page: nothing of a voice note or of money shows', !/Voice note|out loud|🎙|💰/u.test(story.text));
check('story page: a moment with nothing else to show is left out, and not counted', story.moments === 4 && story.days === 2 && /4 moments/.test(story.text));
check('story page: a place is named once, and code in a moment stays text', story.text.split('Marine Drive').length === 2 && /<img src=x/.test(story.text) && story.title !== '1');
const gone = await storyPage(null);
check('story page: a link that was turned off shows nothing of the journey', gone.moments === 0 && !/Fort Kochi/.test(gone.text));
const busyOnce = await storyPage(storyData, n => (n === 1 ? { status: 500, json: {} } : { json: { urls: { 'p/one.png': 'https://ref.supabase.co/one.png' } } }));
check('story page: photos the server could not give the first time are asked for again', busyOnce.photos === 1 && !/could not be loaded/.test(busyOnce.text));
const noPhotos = await storyPage(storyData, n => ({ status: 500, json: { n } }));
check('story page: photos that cannot be loaded are said so, with "Try again"', noPhotos.photos === 0 && noPhotos.moments === 4 && /The photos could not be loaded/.test(noPhotos.text) && /Try again/.test(noPhotos.text));
const fewer = await storyPage(storyData, n => ({ json: { urls: {}, n } }));
check('story page: photos left out are counted', /1 of 1 photos can’t be shown/.test(fewer.text));

// A link opened while the traveller's phone is still sending photos (29 December 2026: those moments stood there
// without their photos, and nothing said so, until the page was opened again).
const openStory = async ({ story, photo = () => ({ contentType: 'image/png', body: PIXEL }) }) => {
  const visit = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await visit.newPage();
  p.on('pageerror', e => errors.push(`story: ${e.message}`));
  const w = { p, story, asked: [], signs: 0, visit };
  await p.clock.install();
  await p.route('https://*.supabase.co/**', route => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (url.endsWith('/rpc/get_trip_story')) return route.fulfill({ json: w.story, headers: CORS });
    if (url.endsWith('/story-photos')) {
      const n = ++w.signs;
      return route.fulfill({ json: { urls: Object.fromEntries((w.story?.moments ?? []).flatMap(m => m.photos).map(f => [f, `https://ref.supabase.co/${f}?n=${n}`])) }, headers: CORS });
    }
    w.asked.push(url.split('.co/')[1]);
    return route.fulfill({ ...photo(url, w), headers: CORS });
  });
  await p.goto(SITE + '/wayfare/story/?s=AbCd1234EfGh');
  await p.locator('.moment').first().waitFor({ timeout: 8000 });
  w.photos = state => p.locator(`button.photo[data-state="${state}"]`).count();
  // The page's clock moves on, and the answers get a moment of real time.
  w.pass = async ms => { for (let left = ms; left > 0; left -= 1000) { await p.clock.runFor(Math.min(left, 1000)); await p.waitForTimeout(25); } };
  w.until = async (what, ms = 5000) => { for (let i = 0; i < ms / 50; i++) { if (await what()) return true; await p.waitForTimeout(50); } return false; };
  return w;
};
const journey = (...photos) => ({ ...storyData, moments: photos.map((list, i) => ({ id: `m${i}`, recorded_at: `2026-12-01T${String(3 + i).padStart(2, '0')}:00:00Z`, body: i === 2 ? '📷' : `Moment ${i}`, mood: null, place_name: null, photos: list })) });
{
  const w = await openStory({ story: journey(['a.png'], [], []) });
  check('story page: a photo shows once it has loaded', await w.until(async () => (await w.photos('ready')) === 1));
  check('story page: a moment whose only photo is still on its way shows a photo that is loading', (await w.p.getByRole('img', { name: 'A photo is on its way' }).count()) === 1 && (await w.p.locator('.moment').count()) === 3);
  await w.p.evaluate(() => { document.querySelector('button.photo img').mine = true; });
  w.story = journey(['a.png'], ['b.png', 'c.png'], ['d.png']);
  await w.pass(5000);
  check('story page: photos that arrive later show by themselves', (await w.until(async () => (await w.photos('ready')) === 4)) && /4 photos/.test(await w.p.locator('#sub').innerText()));
  check('story page: it says that photos are still arriving', (await w.p.locator('#arriving').isVisible()) && /Photos are still arriving · 4 so far/.test(await w.p.locator('#arriving').innerText()));
  check('story page: a photo that is there stays, and is not fetched again', (await w.p.evaluate(() => document.querySelector('button.photo img').mine === true)) && w.asked.filter(u => u.startsWith('a.png')).length <= 2);
  if (shots) await w.p.screenshot({ path: `${shots}/story-arriving.png` });
  await w.pass(46000);
  check('story page: "still arriving" goes when no more photos come', !(await w.p.locator('#arriving').isVisible()));
  await w.p.locator('button.photo').nth(1).click();
  check('story page: a photo opens large, with its number', (await w.p.locator('#viewer-count').innerText()) === '2 / 4');
  w.story = journey(['a.png', 'e.png'], ['b.png', 'c.png'], ['d.png']);
  await w.pass(61000);
  check('story page: the open photo stays open when others arrive before it', await w.until(async () => (await w.p.locator('#viewer-count').innerText()) === '3 / 5'));
  await w.p.keyboard.press('Escape');
  w.story = null;
  await w.pass(61000);
  check('story page: a link that is turned off while the page is open takes the journey away', (await w.until(async () => (await w.p.locator('.moment').count()) === 0)) && !/Fort Kochi/.test(await w.p.evaluate(() => document.body.innerText)) && !(await w.p.locator('#arriving').isVisible()));
  await w.visit.close();
}
{
  const long = photos => journey(...Array.from({ length: 14 }, (_, i) => (i < 3 ? photos : [])));
  const w = await openStory({ story: long([]) });
  const line = () => w.p.getByText('Moment 9', { exact: true }).evaluate(n => n.getBoundingClientRect().top);
  await w.p.getByText('Moment 9', { exact: true }).evaluate(n => window.scrollTo(0, window.scrollY + n.getBoundingClientRect().top - 300));
  await w.p.waitForTimeout(200);
  const before = await line();
  w.story = { ...long([]), moments: long([]).moments.map((m, i) => ({ ...m, photos: i < 3 ? [`${i}a.png`, `${i}b.png`] : [] })) };
  await w.pass(5000);
  const came = await w.until(async () => (await w.p.locator('button.photo').count()) === 6);
  await w.p.waitForTimeout(300);
  const after = await line();
  check(`story page: the line being read stays where it is when photos come in above it (${Math.round(before)}, ${Math.round(after)})`, came && Math.abs(after - before) <= 3);
  await w.visit.close();
}
{
  const w = await openStory({ story: journey(['a.png', 'b.png'], ['c.png']), photo: (url, { fixed }) => (/a\.png\?n=1$/.test(url) || (/b\.png/.test(url) && !fixed) ? { status: 400, json: {} } : { contentType: 'image/png', body: PIXEL }) });
  await w.pass(8000);
  check('story page: a photo whose address no longer works gets a new one', await w.until(async () => (await w.photos('ready')) === 2));
  check('story page: until then it shows as loading, never as an empty place', (await w.photos('loading')) === 1 && (await w.photos('failed')) === 0);
  await w.pass(40000);
  check('story page: a photo that keeps failing says so', (await w.until(async () => (await w.photos('failed')) === 1)) && (await w.p.locator('button.photo[data-state="failed"]').getByText('Didn’t load. Tap to try again.').isVisible()));
  if (shots) await w.p.screenshot({ path: `${shots}/story-failed.png` });
  w.fixed = true;
  await w.p.locator('button.photo[data-state="failed"]').click();
  await w.pass(1000);
  check('story page: and loads when it is tapped', (await w.until(async () => (await w.photos('ready')) === 3)) && !(await w.p.locator('#viewer').isVisible()));
  await w.visit.close();
}

// The live-location page, with slow and late answers from a stand-in server and a clock the test moves on.
const LIVE = '0b8f7c1e-0000-4000-8000-000000000001';
const position = (latitude, active = true) => ({ display_name: 'Asha', label: 'On the way', latitude: active ? latitude : null, longitude: active ? 76.24 : null, accuracy_m: 20, active, updated_at: new Date().toISOString() });
const livePage = async (answer, steps) => {
  const visit = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await visit.newPage();
  p.on('pageerror', e => errors.push(`live: ${e.message}`));
  await p.clock.install();
  let asked = 0;
  await p.route(/^https:/, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (!route.request().url().endsWith('/rpc/get_live_share')) return route.fulfill({ contentType: 'image/png', body: PIXEL, headers: CORS });
    const json = await answer(++asked);
    // The page may have given up on it by now.
    await (json instanceof Error ? route.abort() : route.fulfill({ json, headers: CORS })).catch(() => {});
  });
  await p.goto(`${SITE}/wayfare/live/?id=${LIVE}`);
  const look = async () => {
    await p.waitForTimeout(300);
    return { asked, name: await p.locator('#name').textContent(), text: await p.evaluate(() => document.body.innerText), map: await p.locator('#map').isVisible(), maps: await p.locator('#gmaps').isVisible(), href: await p.locator('#gmaps').getAttribute('href') };
  };
  const after = async s => { for (let left = s; left > 0; left -= 10) { await p.clock.runFor(Math.min(left, 10) * 1000); await p.waitForTimeout(60); } return look(); };
  const seen = await steps(look, after);
  if (shots) await p.screenshot({ path: `${shots}/live-${seen.length}.png` });
  await visit.close();
  return seen;
};
let late;
const slow = new Promise(resolve => { late = resolve; });
const lateAnswer = await livePage(async n => (n === 1 ? position(9.96) : n === 2 ? slow : null), async (look, after) => {
  const first = await look();
  await after(30); // the second question, which gets no answer yet
  const ended = await after(60);
  late(position(9.97));
  return [first, ended, await look()];
});
check('live page: the position shows, with a link to the map', lateAnswer[0].map && /q=9\.96000,76\.24000/.test(lateAnswer[0].href));
check('live page: sharing that ended takes the position away', lateAnswer[1].name === 'Link expired' && !lateAnswer[1].map && !lateAnswer[1].maps);
check('live page: a late answer from before does not bring the position back', lateAnswer[2].name === 'Link expired' && !lateAnswer[2].map && !lateAnswer[2].maps && lateAnswer[2].href === '#');
const lost = await livePage(async n => (n === 2 ? new Error('no connection') : position(9.96 + n / 100, n < 4)), async (look, after) => {
  await look();
  return [await after(30), await after(30), await after(30), await after(90)];
});
check('live page: without a connection it keeps the last position, says so, and tries again', lost[0].map && /Could not update the location/.test(lost[0].text) && lost[1].map && !/Could not update/.test(lost[1].text) && /9\.99000/.test(lost[1].href));
check('live page: once sharing has ended it stops asking', /Sharing ended/.test(lost[2].text) && !lost[2].map && lost[3].asked === lost[2].asked);

check('no page errors, failed requests or requests to other sites', errors.length === 0);
for (const [s, n] of results) console.log(s, n);
if (errors.length) console.log('errors:', [...new Set(errors)].slice(0, 8));
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
