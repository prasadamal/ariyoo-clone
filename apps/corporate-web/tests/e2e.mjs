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
const storyPage = async answer => {
  const visit = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await visit.newPage();
  p.on('pageerror', e => errors.push(`story: ${e.message}`));
  await p.route('https://*.supabase.co/**', route => {
    const url = route.request().url();
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.endsWith('/rpc/get_trip_story')) return route.fulfill({ json: answer, headers });
    if (url.endsWith('/story-photos')) return route.fulfill({ json: { urls: { 'p/one.png': 'https://ref.supabase.co/one.png' } }, headers });
    return route.fulfill({ contentType: 'image/png', body: PIXEL, headers });
  });
  await p.goto(SITE + '/wayfare/story/?s=AbCd1234EfGh');
  await p.waitForTimeout(800);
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

check('no page errors, failed requests or requests to other sites', errors.length === 0);
for (const [s, n] of results) console.log(s, n);
if (errors.length) console.log('errors:', [...new Set(errors)].slice(0, 8));
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
