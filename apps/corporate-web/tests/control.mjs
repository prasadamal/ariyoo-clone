// The owner's page /control in a real browser, with made-up servers (tests/control-servers.mjs): who gets in, every screen on
// a phone and a computer, every button, and what happens when a server says no.
//   node tools/serve.mjs &   then   SITE_URL=http://localhost:4000 node tests/control.mjs [screenshot-dir]
// Needs Playwright. BROWSER=firefox or webkit runs the same checks in Firefox or Safari's engine.
import { createRequire } from 'node:module';
import { LENA, NIA, TOM, servers } from './control-servers.mjs';
const { chromium, firefox, webkit } = createRequire(import.meta.url)('playwright');

const SITE = process.env.SITE_URL || 'http://localhost:4000', URL_ = `${SITE}/control/`;
const shots = process.argv[2];
const PHONE = { width: 390, height: 844 }, DESK = { width: 1280, height: 850 };
const results = [];
const browser = await { chromium, firefox, webkit }[process.env.BROWSER || 'chromium'].launch();

/** A browser of its own, with servers of its own. `signedIn`: the pass of an earlier sign-in is there. */
async function open({ signedIn = true, viewport = PHONE, scheme = 'light', hash = '', change = () => {} } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1, timezoneId: 'Asia/Kolkata' });
  const server = servers(), errors = [];
  change(server.state);
  await ctx.route(/^https:\/\//, route => (/supabase\.co|image\.tmdb\.org|m\.media-amazon\.com/.test(route.request().url()) ? server.answer(route) : (errors.push(`outside request: ${route.request().url()}`), route.abort())));
  if (signedIn) await ctx.addInitScript(() => { if (location.protocol === 'http:' && !sessionStorage.getItem('begun')) { sessionStorage.setItem('begun', '1'); sessionStorage.setItem('ariyoo-control', JSON.stringify({ access_token: 'pass-1', refresh_token: 'again-1', user: { id: '00000000-0000-4000-8000-000000000001', email: 'owner@example.com' } })); } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  let picturing = false;
  page.on('console', m => { if (!picturing && m.type() === 'error' && !/Failed to load resource|status of 4\d\d/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${URL_}${hash && `#/${hash}`}`);
  const press = (name, scope = page) => scope.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
  // In Safari's engine Playwright adds a style of its own for a picture, which the page's rules refuse.
  const picture = async options => { picturing = true; await page.screenshot(options); await page.waitForTimeout(30); picturing = false; };
  return { ctx, page, errors, press, picture, ...server, sheet: page.locator('dialog[open]').last(),
    go: async to => { await page.evaluate(one => { location.hash = `#/${one}`; }, to); await page.locator('.screen h1').first().waitFor(); },
    sees: text => page.getByText(text).first().waitFor().then(() => true, () => false),
    asked: (path, method = 'POST') => server.calls.filter(one => one.path.includes(path) && one.method === method) };
}
async function test(name, run) {
  const began = Date.now(), checks = [];
  let one;
  try { await run({ open: async options => (one = await open(options)), check: (what, ok) => checks.push([ok ? 'PASS' : 'FAIL', `${name}: ${what}`]) }); }
  catch (problem) { checks.push(['FAIL', `${name}: ${problem.message.split('\n').slice(0, 3).join(' ')}`]); if (shots) await one?.page.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); }
  if (one) { checks.push([one.errors.length ? 'FAIL' : 'PASS', `${name}: no errors on the page${one.errors.length ? ` (${[...new Set(one.errors)].join(' | ')})` : ''}`]); await one.ctx.close(); }
  results.push(...checks);
  if (process.env.TIMES) console.log(`${((Date.now() - began) / 1000).toFixed(1)} s  ${name}`);
}

const tests = [
  ['without a sign-in', async ({ open, check }) => {
    const { page, calls, sees, press } = await open({ signedIn: false, hash: 'people' });
    check('only the sign-in is there', await sees('Private. Sign in with the owner’s Google account.') && await page.locator('nav, .screen').count() === 0);
    check('with Google and nothing else', await page.getByRole('button').count() === 1 && await page.locator('input:not([type=checkbox])').count() === 0);
    check('nothing was asked of a server', calls.length === 0);
    let asked = null;
    await page.route(/^https:\/\/accounts\.google\.com\//, route => { asked = new URL(route.request().url()).searchParams; return route.fulfill({ contentType: 'text/html', body: 'Google' }); });
    await press('Continue with Google');
    await page.getByText('Google', { exact: true }).waitFor();
    check('Google is asked for this page’s sign-in', asked?.get('redirect_uri') === `${new URL(SITE).origin}/wayfare/google/` && asked.get('response_type') === 'id_token' && /^[0-9a-f]{64}$/.test(asked.get('nonce')));
    await page.goto(`${SITE}/wayfare/google/#state=${asked.get('state')}&id_token=made.up.token`);
    check('back from Google it opens', await page.getByRole('heading', { name: 'Home', level: 1 }).waitFor().then(() => true));
    const kept = await page.evaluate(() => [sessionStorage.getItem('ariyoo-control'), localStorage.getItem('ariyoo-control')]);
    check('the sign-in goes with the tab unless kept', Boolean(kept[0]) && kept[1] === null);
  }],
  ['kept on this device', async ({ open, check }) => {
    const { page, press, calls } = await open({ signedIn: false });
    await page.getByText('Keep me signed in here').click();
    let state = '';
    await page.route(/^https:\/\/accounts\.google\.com\//, route => { state = new URL(route.request().url()).searchParams.get('state'); return route.fulfill({ contentType: 'text/html', body: 'Google' }); });
    await press('Continue with Google');
    await page.getByText('Google', { exact: true }).waitFor();
    await page.goto(`${SITE}/wayfare/google/#state=${state}&id_token=made.up.token`);
    await page.getByRole('heading', { name: 'Home', level: 1 }).waitFor();
    check('kept', await page.evaluate(() => Boolean(localStorage.getItem('ariyoo-control')) && !sessionStorage.getItem('ariyoo-control')));
    await page.goto(`${URL_}#/settings`); await page.reload();
    await page.locator('main').getByRole('button', { name: 'Sign out' }).click();
    await page.getByText('Private. Sign in').waitFor();
    check('signing out takes it off the device and tells the server', await page.evaluate(() => !localStorage.getItem('ariyoo-control')) && calls.some(one => one.path.startsWith('/auth/v1/logout')));
  }],
  ['an account that isn’t an admin', async ({ open, check }) => {
    const { page, sees, calls } = await open({ change: state => { state.admin = false; } });
    check('is told so and sees nothing', await sees('Not for this account') && await page.locator('nav, .screen').count() === 0);
    check('nothing else was asked', calls.every(one => one.path.endsWith('/is_admin')));
  }],
  ['back from Google', async ({ open, check }) => {
    const { page, calls } = await open({ signedIn: false });
    await page.evaluate(() => localStorage.setItem('wayfare-google-trip', JSON.stringify({ state: '0123456789abcdef', rawNonce: 'n1', at: Date.now(), to: 'control', keep: false })));
    await page.goto('about:blank');
    await page.goto(`${SITE}/wayfare/google/#state=0123456789abcdef&id_token=made.up.token`);
    await page.getByRole('heading', { name: 'Home', level: 1 }).waitFor();
    const sent = calls.find(one => one.path.includes('grant_type=id_token'));
    check('the hand-over page brings Google’s answer here', sent?.body.id_token === 'made.up.token' && sent.body.nonce === 'n1');
    check('and it is out of the address', !page.url().includes('id_token') && page.url().startsWith(URL_));
  }],
  ['somebody else’s Google answer', async ({ open, check }) => {
    const { page, calls, sees } = await open({ signedIn: false });
    await page.evaluate(() => localStorage.setItem('wayfare-google-trip', JSON.stringify({ state: 'abc', rawNonce: 'n1', at: Date.now(), to: 'control' })));
    await page.goto('about:blank');
    await page.goto(`${URL_}#state=other&id_token=made-up`);
    check('is not used', await sees('Private. Sign in') && !calls.some(one => one.path.startsWith('/auth/')));
  }],
  ['in another site’s frame', async ({ open, check }) => {
    const { page, ctx, sees } = await open();
    await sees('Waiting for you'); await page.waitForLoadState('networkidle');
    await ctx.route(`${SITE}/framed`, route => route.fulfill({ contentType: 'text/html', body: '<title>x</title><iframe src="/control/" width="380" height="700"></iframe>' }));
    await page.goto(`${SITE}/framed`);
    const inside = page.frameLocator('iframe');
    check('it opens only by itself', await inside.getByText('This page opens only by itself.').waitFor().then(() => true, () => false) && await inside.locator('nav, button').count() === 0);
  }],
  ['a pass that ran out', async ({ open, check }) => {
    const { page, calls, sees } = await open({ change: state => { state.expired = true; } });
    await page.getByRole('heading', { name: 'Home', level: 1 }).waitFor();
    check('is renewed without a word, once', await sees('Waiting for you') && calls.filter(one => one.path.includes('refresh_token')).length === 1);
  }],
  ['a pass that can’t be renewed', async ({ open, check }) => {
    const { page, sees } = await open({ change: state => { state.expired = true; state.passes = 9; } });
    check('asks to sign in again', await sees('Please sign in again.') && await page.locator('.screen').count() === 0);
  }],
  ['home', async ({ open, check }) => {
    const { page, sees, go } = await open();
    check('says what waits', await sees('Reports, one about child safety') && await sees('People who want the Verified badge'));
    check('the menu counts it', await page.locator('nav a[data-to=reports] .count').textContent() === '4');
    await page.getByPlaceholder('Find a person or a film').fill('len');
    check('finds people in both apps', await sees('Lena Varma') && await sees('@lena.v · lena@example.com'));
    await page.getByPlaceholder('Find a person or a film').fill('salt road');
    check('finds a film', await sees('2016 · Spanish · Drama, Crime'));
    await page.getByPlaceholder('Find a person or a film').fill('zzz');
    check('says when nothing fits', await sees('No person and no film fits “zzz”.'));
    await go('nonsense/%E0%A4%A');
    check('an address that doesn’t exist is the first page', await page.locator('.screen h1').textContent() === 'Home');
  }],
  ['a person in TwoTickets', async ({ open, check }) => {
    const { page, sees, press, sheet, go, asked, state } = await open({ hash: `person/tt/${LENA}` });
    check('details, and the same email in Wayfare', await sees('Second row, aisle seat.') && await sees('The same email address is here too:') && await sees('@lena.v'));
    await press('Change details');
    await sheet.getByLabel('Name').fill('Nobody'); await press('Save', sheet);
    check('a name the server refuses is told and stays', await sees('That name isn’t allowed') && await sheet.getByLabel('Name').inputValue() === 'Nobody');
    await sheet.getByLabel('Name').fill('Lena V.'); await press('Save', sheet);
    await page.getByRole('heading', { name: 'Lena V.' }).waitFor();
    check('only what changed is sent', JSON.stringify(asked(`/people/${LENA}`, 'PATCH').at(-1).body) === '{"name":"Lena V."}');
    await press('Change details'); await sheet.getByLabel('Name').fill('Half done'); await sheet.getByRole('button', { name: 'Close' }).click();
    check('leaving a half-done change asks first', await sees('Leave without saving?'));
    await press(/Keep writing|Stay|Go on/, page.locator('dialog[open]').last());
    check('and what was written is still there', await page.locator('dialog[open]').first().getByLabel('Name').inputValue() === 'Half done');
    await go('people'); await go(`person/tt/${LENA}`);
    await press('Suspend'); await press(/Suspend/, sheet);
    await page.getByRole('button', { name: /Lift|Let them back/ }).waitFor();
    check('suspended, and it can be lifted', state.tt[0].suspended === true);
    await press('Delete account');
    const del = sheet.getByRole('button', { name: 'Delete for good' });
    check('deleting needs the name', await del.isDisabled());
    await sheet.getByPlaceholder('Their name').fill('Somebody'); check('another name isn’t enough', await del.isDisabled());
    await sheet.getByPlaceholder('Their name').fill('lena v.'); await del.click();
    await page.getByRole('heading', { name: 'People', level: 1 }).waitFor();
    check('deleted once', asked(`/people/${LENA}`, 'DELETE').length === 1 && state.tt.length === 1);
  }],
  ['a person in Wayfare', async ({ open, check }) => {
    const { page, sees, press, sheet, asked, calls, state } = await open({ hash: `person/wf/${NIA}` });
    check('numbers, and no journeys', await sees('Their journeys stay closed, also to you') && await sees('shared links'));
    await press('Change details'); await sheet.getByLabel('Username').fill('owner'); await press('Save', sheet);
    check('a username that is taken is told', await sees('Somebody has this username already'));
    await sheet.getByLabel('Username').fill('nia.trains'); await press('Save', sheet); await page.getByText('@nia.trains').first().waitFor();
    await press(/Stop 2 shared links/); await press(/Stop|Turn/, sheet);
    await page.getByRole('button', { name: /shared link/ }).first().waitFor({ state: 'detached' });
    check('links stopped, and their public files removed', asked('/object/stories', 'DELETE').length >= 1 || calls.some(one => one.method === 'DELETE' && one.path.startsWith('/storage/')));
    await press('Delete account');
    await sheet.getByRole('textbox').fill('nia.trains'); await press('Delete for good', sheet);
    await page.getByRole('heading', { name: 'People', level: 1 }).waitFor();
    check('deleted by the function that removes the photos too', asked('/functions/v1/remove-account').length === 1 && !state.wf.some(one => one.id === NIA));
  }],
  ['reports', async ({ open, check }) => {
    const { page, sees, press, sheet, state, asked } = await open({ hash: 'reports' });
    await page.getByText('May be under 18, or child safety').waitFor();
    check('child safety first, both apps together', await page.evaluate(() => { const all = document.querySelector('.screen').textContent, at = word => all.indexOf(word); return at('May be under 18') < at('Spam') && at('May be under 18') < at('Rude words'); }) && await sees('Rude words about a place.'));
    await press('Their chat'); check('a reported pair’s chat', await sees('Click this link now') && await sees('That you looked is written in the log.'));
    await sheet.getByRole('button', { name: 'Close' }).click();
    await press('Hide it from everyone'); await page.waitForFunction(() => /Show it again|Hidden/.test(document.body.textContent)); check('a reported text can be hidden', state.wfReports[0].hidden === true);
    await press('Give the badge'); await page.getByText('Wants the Verified badge').waitFor({ state: 'detached' }); check('the badge', state.tt[0].verification === 'verified');
    await press('Done'); if (await page.locator('dialog[open]').count()) await sheet.getByRole('button').last().click();
    await page.waitForTimeout(400);
    check('a report is closed once', asked('/moderation/', 'PATCH').length === 1 && ['resolved', 'actioned'].includes(state.reports.find(one => one.id === 12).status));
    await page.getByPlaceholder('Paste the link').fill('hello'); await press('Turn it off');
    check('something that isn’t a link is told', await sees(/link/i));
  }],
  ['a film', async ({ open, check }) => {
    const { page, sees, press, sheet, state, asked, go } = await open({ hash: 'films' });
    await page.getByPlaceholder('Title').fill('salt'); await page.getByText('Salt Road').first().click();
    await page.getByRole('heading', { name: 'Salt Road' }).waitFor();
    await press('Change details'); await sheet.getByRole('spinbutton', { name: 'Year' }).fill('2017'); await sheet.getByText('Thriller', { exact: true }).click(); await press('Save', sheet);
    await page.getByText('2017 · Spanish').first().waitFor();
    check('details changed, and only those', Object.keys(asked('/films/1000011', 'PATCH')[0].body).sort().join() === 'genres,year');
    await press('Change details'); check('what is set by hand can go back to automatic', await sees(/automatic/i)); await sheet.getByRole('button', { name: 'Close' }).click();
    await press('Change the poster'); await sheet.getByText('OMDb').first().waitFor();
    check('posters of TMDB and OMDb side by side, with TMDB’s sentence', await sheet.locator('img').count() === 9 && await sees('This product uses the TMDB API but is not endorsed or certified by TMDB.'));
    await sheet.locator('button:has(img)').nth(2).click(); await page.getByText('Chosen by you').first().waitFor();
    check('the chosen one is kept', /image\.tmdb\.org/.test(state.films.at(-1).chosen));
    await press('Hide it'); await press(/Hide/, sheet); await page.getByRole('button', { name: /Show it|Bring it back/ }).waitFor(); check('hidden, and it can come back', state.films.at(-1).hidden === true);
    await go('film/1000011'); await press('It’s here twice'); await sheet.getByRole('searchbox').fill('night'); await sheet.getByText('Night Ferry').click(); await press(/Put|Merge|Make|one/, page.locator('dialog[open]').last());
    await page.getByRole('heading', { name: 'Night Ferry' }).waitFor(); check('two of the same become one', !state.films.some(one => one.id === 1000011));
  }],
  ['a film tapped while its search is still waiting', async ({ open, check }) => {
    const { page } = await open({ hash: 'films' });
    await page.getByText('Salt Road').first().waitFor();
    // The search runs a blink after the last letter. By then the tap has gone to the film, whose page isn't drawn yet.
    await page.evaluate(() => {
      const input = document.querySelector('.screen input'); input.value = 'salt'; input.dispatchEvent(new Event('input', { bubbles: true }));
      const until = performance.now() + 500; while (performance.now() < until) { /* a slow phone */ }
      [...document.querySelectorAll('a[href="#/film/1000011"]')].at(0).click();
    });
    await page.getByRole('heading', { name: 'Salt Road' }).waitFor().catch(() => undefined);
    check('the film opens, and the search does not take its place', await page.getByRole('heading', { name: 'Salt Road' }).count() === 1 && new URL(page.url()).hash === '#/film/1000011');
    await page.waitForTimeout(500);
    check('and its address stays', new URL(page.url()).hash === '#/film/1000011');
  }],
  ['adding a film', async ({ open, check }) => {
    const { page, sees, press, sheet, state, asked } = await open({ hash: 'films/add' });
    await page.getByRole('searchbox').fill('lantern'); await press('Add'); await page.getByRole('heading', { name: 'Lantern Street' }).waitFor();
    check('from TMDB', asked('/films')[0].body.tmdbId === 77 && state.films.length === 13);
    await page.goto('about:blank'); await page.goto(`${URL_}#/films/add`);
    await press(/Add it by hand/); await page.getByLabel('Title').last().fill('Salt Road'); await page.getByRole('spinbutton', { name: 'Year' }).fill('2016'); await page.getByLabel('Language').fill('Spanish'); await page.getByText('Drama', { exact: true }).click(); await press('Add the film');
    check('a film that is there already is told', await sees(/is there already|have it/i));
    await sheet.getByRole('button', { name: 'Close' }).click();
    check('closing that keeps what was typed', await page.getByRole('spinbutton', { name: 'Year' }).inputValue() === '2016');
    await press('Add the film'); await press('Yes, add it', sheet); await page.getByRole('heading', { name: 'Salt Road' }).waitFor();
    check('and added when it is another one', state.films.length === 14);
  }],
  ['the day’s ten', async ({ open, check }) => {
    const { page, sees, press, sheet, state, asked } = await open({ hash: 'day' });
    await press('Change Paper Moons'); await sheet.getByRole('button', { name: /Salt Road/ }).waitFor();
    check('a film that is in it can’t be taken twice', await sheet.getByRole('button', { name: /Night Ferry/ }).isDisabled());
    await sheet.getByRole('button', { name: /Salt Road/ }).click(); await page.getByPlaceholder(/Your own line/).fill('From the coast'); await press('Change it', page.locator('dialog[open]').last());
    await page.getByRole('button', { name: 'Change Salt Road' }).waitFor();
    const sent = asked('/days/')[0].body;
    check('swapped, with the owner’s line', sent.out === 104 && sent.in === 1000011 && Object.values(sent).includes('From the coast') && state.days[0].ids[4] === 1000011);
    check('today can’t be handed back: people have it already', await sees('Day 40') && await page.getByRole('button', { name: 'Let the app choose' }).count() === 0);
    await page.getByRole('radio').nth(1).click(); await sees('Day 41');
    await press('Change Rain on Tin'); await sheet.getByRole('button', { name: /Salt Road/ }).click(); await press('Change it', page.locator('dialog[open]').last());
    await page.getByRole('button', { name: 'Change Salt Road' }).waitFor(); check('tomorrow stays open after a change', state.days[1].changed === true && await sees(/Day 41 · changed by you/));
    await press('Let the app choose'); await press('Let the app choose', sheet);
    await page.getByRole('button', { name: 'Change Rain on Tin' }).waitFor(); check('and back to how it was', state.days[1].changed === false);
  }],
  ['messages', async ({ open, check }) => {
    const { page, press, sheet, state, asked, sees } = await open({ hash: 'messages?app=wf' });
    const me = page.getByRole('button', { name: '1. Send it to me' }), all = page.getByRole('button', { name: /^2\. Send it to/ });
    await me.waitFor(); check('nothing to send yet', await me.isDisabled() && await all.isDisabled());
    await page.getByLabel('Title').fill('Clips are here'); await page.getByLabel('Message', { exact: true }).fill('Add up to 30 seconds.');
    check('everyone only after the owner’s own phone', await all.isDisabled());
    await me.click(); await page.waitForFunction(() => [...document.querySelectorAll('button')].some(one => one.textContent.startsWith('2. Send') && !one.disabled));
    await page.getByLabel('Title').fill('Clips are here!'); check('other words need another test', await all.isDisabled());
    await me.click(); await page.waitForFunction(() => [...document.querySelectorAll('button')].some(one => one.textContent.startsWith('2. Send') && !one.disabled));
    await all.click(); check('and it asks before it goes out', await sees('Send it to 1 person?') && state.sent.wf.length === 2);
    await sheet.getByRole('button').last().click(); await page.waitForTimeout(500);
    check('sent to everyone once', asked('/functions/v1/announce').filter(one => one.body.action === 'everyone' || one.body.action === 'send').length === 1);
    await page.getByPlaceholder(/Backups are slow/).fill('Slow today.'); await press('Show it'); if (await page.locator('dialog[open]').count()) await sheet.getByRole('button').last().click();
    await page.getByRole('button', { name: 'Take it away' }).waitFor(); check('the banner', state.banner.message === 'Slow today.' && await sees('Slow today.'));
  }],
  ['feedback, log and settings', async ({ open, check }) => {
    const { page, press, sheet, state, sees, go } = await open({ hash: 'feedback' });
    await press('Done'); await page.getByText('Please add a dark ticket.').waitFor({ state: 'detached' }); check('read', state.feedback[0].status !== 'new');
    await go('log'); check('the log of TwoTickets', await sees('What was done here')); await page.getByRole('radio', { name: 'Wayfare' }).click(); check('the log of Wayfare', await sees(/Changed|details/) && await sees('Looked at a person'));
    await go('settings'); await press('Open dating');
    check('opening dating asks first', await sheet.isVisible() && state.platform.datingLaunched === false);
    await sheet.getByRole('button', { name: 'Cancel' }).click(); check('and Cancel changes nothing', state.platform.datingLaunched === false);
  }],
  ['before TwoTickets’ server knows this page', async ({ open, check }) => {
    const { sees, page } = await open({ change: state => { state.ttKnows = false; } });
    check('Wayfare works, and the rest is said plainly', await sees('journeys') && await sees(/doesn’t accept this sign-in yet/));
    check('still signed in', await page.locator('nav').count() === 1);
  }],
  ['two quick taps', async ({ open, check }) => {
    const { page, asked } = await open({ hash: 'feedback', change: state => { state.slow = 250; } });
    const done = page.getByRole('button', { name: 'Done' }).first(); await done.waitFor();
    await done.evaluate(one => { one.click(); one.click(); }); await page.waitForTimeout(900);
    check('do it once', asked('/feedback/', 'PATCH').length + asked('/rpc/admin_feedback_mark').length === 1);
  }],
  ...[['phone', PHONE, 'light'], ['dark', PHONE, 'dark'], ['small', { width: 320, height: 640 }, 'light'], ['desk', DESK, 'light'], ['small, wide letters', { width: 320, height: 640 }, 'light']].map(([label, viewport, scheme]) => [`every screen, ${label}`, async ({ open, check }) => {
    const { page, picture } = await open({ viewport, scheme });
    // Another phone's letters can be wider than this computer's.
    if (/wide/.test(label)) await page.evaluate(() => { document.documentElement.style.setProperty('font-family', "'DejaVu Sans', Verdana, sans-serif", 'important'); document.body.style.setProperty('font-family', 'inherit', 'important'); });
    for (const [name, hash] of Object.entries({ home: '', people: 'people', tt: `person/tt/${TOM}`, wf: `person/wf/${NIA}`, films: 'films', film: 'film/1000011', add: 'films/add', day: 'day', reports: 'reports', messages: 'messages', banner: 'messages?app=wf', feedback: 'feedback', numbers: 'numbers', wfnumbers: 'numbers?app=wf', errors: 'errors', log: 'log', settings: 'settings', more: 'more' })) {
      await page.evaluate(one => { location.hash = `#/${one}`; }, hash);
      await page.waitForFunction(() => document.querySelector('.screen h1') && !/Loading…/.test(document.querySelector('.screen').textContent));
      const wide = await page.evaluate(() => [...document.querySelectorAll('.screen *')].filter(one => one.getBoundingClientRect().right > innerWidth + 1 && !one.closest('.strip, .pills, .scroll, .segments, table, svg, [role=tablist], [role=group], [role=radiogroup]')).slice(0, 2).map(one => `${one.tagName}.${one.className}`));
      check(`${name} fits${wide.length ? ` (${wide})` : ''}`, !wide.length && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
      const unnamed = await page.evaluate(() => [...document.querySelectorAll('button, a, input, select, textarea')].filter(one => one.offsetParent && !(one.textContent.trim() || one.getAttribute('aria-label') || one.labels?.length || one.placeholder || one.querySelector('img[alt]:not([alt=""])'))).length);
      check(`${name}: every control has a name`, unnamed === 0);
      if (shots) await picture({ path: `${shots}/control-${label.replace(/\W+/g, '-')}-${name}.png`, fullPage: label !== 'desk' });
    }
  }])
];
const only = process.env.ONLY;
const waiting = tests.filter(([name]) => !only || name.includes(only));
await Promise.all(Array.from({ length: 4 }, async () => { while (waiting.length) await test(...waiting.shift()); }));
await browser.close();
const bad = results.filter(([state]) => state === 'FAIL');
for (const [state, name] of process.env.ALL ? results : bad) console.log(state, name);
console.log(`${results.length - bad.length} of ${results.length} passed`);
process.exit(bad.length ? 1 : 0);
