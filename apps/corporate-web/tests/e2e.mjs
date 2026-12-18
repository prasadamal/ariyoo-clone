// End-to-end checks in a real browser.
//   node tools/serve.mjs &   then   SITE_URL=http://localhost:4000 node tests/e2e.mjs [screenshot-dir]
// Needs Playwright with Chromium.
import { chromium } from 'playwright';

const SITE = process.env.SITE_URL || 'http://localhost:4000';
const EMAIL = 'support@ariyoo.app';
const shots = process.argv[2];
const PAGES = ['/', '/apps/', '/wayfare/', '/twotickets/', '/apps/adukku/', '/apps/anyrate/', '/support/', '/trust/', '/testers/',
  '/company/', '/press/', '/updates/', '/legal/', '/wayfare/privacy/', '/wayfare/terms/', '/wayfare/delete-account/'];
const results = [];
const errors = [];
const check = (name, ok) => results.push([ok ? 'PASS' : 'FAIL', name]);
// Opening and closing are animated, so wait a moment for the end state.
const becomes = (locator, state) => locator.waitFor({ state, timeout: 3000 }).then(() => true, () => false);
const slug = url => url.replace(/^\/|\/$/g, '').replace(/\//g, '-') || 'home';

const browser = await chromium.launch();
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
await page.locator('.bento').getByRole('link', { name: /See Wayfare/ }).click();
await page.waitForURL('**/wayfare/');
check('home: "See Wayfare" opens the Wayfare page', page.url().endsWith('/wayfare/'));
check('Wayfare page: header marks Apps as the current section', (await page.locator('.site-header .nav a[aria-current]').textContent()).trim() === 'Apps');
check('Wayfare page: ten real screenshots', (await page.locator('.shots img').count()) === 10);
check('Wayfare page: links to privacy, terms, deletion and support', (await page.locator('.link-cards a').evaluateAll(as => as.map(a => a.getAttribute('href')).join(' '))) === '/wayfare/privacy/ /wayfare/terms/ /wayfare/delete-account/ /support/#wayfare-help');
check('Wayfare page: tester email has a subject', (await page.locator(`a[href="mailto:${EMAIL}?subject=Wayfare%20tester"]`).count()) >= 1);

// The app launcher (the grid button in the header) opens, lists every app and closes with Escape.
await page.getByRole('button', { name: 'All Ariyoo apps' }).click();
check('launcher: opens with every app', await page.locator('#launcher').isVisible() && (await page.locator('#launcher .launcher-grid a').count()) === 4);
await page.keyboard.press('Escape');
check('launcher: Escape closes it', await becomes(page.locator('#launcher'), 'hidden'));

await page.goto(SITE + '/support/');
await page.getByText('How do I delete my Wayfare account?').click();
check('support: a question opens to show its answer', await becomes(page.getByText('Without the app, see'), 'visible'));
const visibleQuestions = () => page.locator('.faq details:visible').count();
const all = await visibleQuestions();
await page.locator('label[for="t-twotickets"]').click();
const tt = await visibleQuestions();
check('support: the TwoTickets topic shows only TwoTickets questions', tt > 0 && tt < all && (await page.locator('#adukku-help').isVisible()) === false);
await page.locator('label[for="t-all"]').click();
check('support: "All" shows every question again', (await visibleQuestions()) === all);

await page.goto(SITE + '/wayfare/delete-account/');
check('delete-account page: steps in the app and by email', (await page.getByText('Delete forever').count()) >= 1 && (await page.getByText('Delete my Wayfare account').count()) >= 1);
await page.goto(SITE + '/wayfare/privacy/');
check('privacy page: names Cloudflare and Render for the website', (await page.getByText(/Render.*Cloudflare|Cloudflare.*Render/).count()) >= 1);
for (const [oldPage, target] of [['/apps.html', '/apps/'], ['/contact.html', '/support/'], ['/trust.html', '/trust/'], ['/apps/wayfare/', '/wayfare/']]) {
  await page.goto(SITE + oldPage);
  await page.waitForURL(`**${target}`, { timeout: 5000 }).catch(() => {});
  check(`${oldPage} forwards to ${target}`, page.url().endsWith(target));
}
const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
watch(phone);
await phone.goto(SITE + '/');
await phone.locator('.bar-end button[popovertarget="menu"]:not([popovertargetaction])').click();
await phone.locator('#menu').getByRole('link', { name: 'Help center' }).click();
await phone.waitForURL('**/support/');
check('phone menu: opens and goes to the help center', phone.url().endsWith('/support/'));
await page.goto(SITE + '/nope');
check('unknown address shows the 404 page', (await page.getByText("We couldn't find that page.").count()) === 1);
await page.goto(SITE + '/wayfare');
check('/wayfare without a slash still opens the Wayfare page', (await page.locator('h1').textContent()) === 'Your travel companion.');

check('no page errors, failed requests or requests to other sites', errors.length === 0);
for (const [s, n] of results) console.log(s, n);
if (errors.length) console.log('errors:', [...new Set(errors)].slice(0, 8));
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
