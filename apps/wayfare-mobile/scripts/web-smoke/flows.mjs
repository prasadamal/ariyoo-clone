// What the browser test does (scripts/web-smoke.mjs). Each flow has a Wayfare of its own.
import { makeCloud, makePerson } from './fake-cloud.mjs';

const expect = (yes, what) => {
  if (!yes) throw new Error(what);
};
const same = (got, wanted, what) => expect(JSON.stringify(got) === JSON.stringify(wanted), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`);
const pause = (w, ms) => w.page.waitForTimeout(ms);

/** An open-ended journey from today. Leaves its page open. */
async function newJourney(w, title = 'Manali with friends') {
  await w.go('/trip/new/');
  await w.page.getByPlaceholder('Name your journey').fill(title);
  await w.page.getByLabel('Going to').first().fill('Manali');
  await w.press(w.page.getByRole('switch', { name: 'No end date yet' }));
  await w.text('Create journey');
  await w.sees('Your first moment');
  return w.page.url().split('/trip/')[1].replace(/\/$/, '');
}
const words = w => w.page.getByPlaceholder(/What happened/).filter({ visible: true }).first();
async function saveMoment(w, text) {
  // A tap first, like a person: it waits until nothing lies over the box. While the sign-in is brought back, a cover does,
  // and the pages under it are made anew (RootStack); fill() alone would write through the cover into the old one.
  await w.press(words(w), 0);
  await words(w).fill(text);
  await w.button('Save moment');
  await w.sees(text);
}
/** Picks from a menu once it stands there. While it opens it can't be seen yet, and it still moves to its place. */
async function pick(w, name, wait) {
  const item = w.page.getByRole('menuitem', { name }).filter({ visible: true }).first();
  await item.waitFor({ timeout: 10_000 });
  const shown = () => item.evaluate(n => { let seen = 1; for (let e = n; e; e = e.parentElement) seen *= Number(getComputedStyle(e).opacity); return seen > 0.99; });
  for (let i = 0; !(await shown()); i++) {
    expect(i < 100, `the menu with ${name} never opened`);
    await pause(w, 50);
  }
  await w.press(item, wait);
}
async function choose(w, open, files) {
  const [chooser] = await Promise.all([w.page.waitForEvent('filechooser', { timeout: 8000 }), open()]);
  await chooser.setFiles(files);
}
/** Every one of the person's own pictures on the page is really there (from the phone, or from the account). */
const pictures = w => w.page.evaluate(() => [...document.images].filter(i => /\/_files\/|^blob:|entry-media/.test(i.src)).map(i => i.complete && i.naturalWidth > 0));

export const flows = {
  welcome: {
    what: 'the first visit: welcome pages, then the one Google button',
    run: async ({ device }) => {
      const w = await device({ signedIn: false });
      await w.go('/');
      await w.sees('Every trip, kept as it happened');
      await w.picture('first');
      await w.text('Skip');
      await w.sees('Continue with Google');
      await w.sees('Put Wayfare on your Home Screen').catch(() => undefined); // only where the browser can
      await w.picture('sign-in');
      expect(!(await w.page.getByLabel('To Journeys').count()), 'nobody is signed in: no way to Journeys');
    },
  },

  journey: {
    what: 'a journey with photos, a mood, a voice note and a place, all there after opening again',
    run: async ({ device, engine, file }) => {
      const w = await device();
      const id = await newJourney(w);
      await words(w).fill('Chai at the dhaba before the climb.');
      await w.text('Photo');
      await w.sees('Choose from library');
      await choose(w, () => w.text('Choose from library'), [file('photo.jpg')]);
      await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
      await w.text('Mood');
      await pick(w, /Cold/);
      // Only Chromium has a made-up microphone.
      if (engine === 'chromium') {
        await w.text('Voice', 1500);
        await w.text(/tap to stop/);
        await w.sees('Voice note');
      }
      await w.text('Place');
      await w.sees('Added Manali');
      await w.picture('writing');
      await w.button('Save moment');
      await w.sees('Chai at the dhaba before the climb.');
      await w.sees('1 moment');
      await pause(w, 500);
      // Opened again, as after a restart of the phone.
      await w.go(`/trip/${id}`);
      await w.sees('Chai at the dhaba before the climb.');
      await w.sees(/Cold/);
      await pause(w, 800);
      const shown = await pictures(w);
      expect(shown.length >= 1 && shown.every(Boolean), `the photo is there after opening again: ${shown}`);
      await w.picture('again');
      if (engine === 'chromium') {
        await w.press(w.page.getByRole('button', { name: /Play/ }));
        await w.page.getByRole('button', { name: /Pause/ }).waitFor({ timeout: 5000 });
      }
      // Big, and away again.
      await w.press(w.page.locator('img[src*="_files"]').last());
      await w.press(w.page.getByRole('button', { name: /Close/ }));
      // Deleted after a question.
      await w.press(w.page.getByRole('button', { name: /Moment options|More|options/i }).last());
      await w.press(w.page.getByText(/^Delete/));
      await w.dialog.waitFor({ timeout: 5000 });
      await w.picture('question');
      await w.press(w.dialog.getByRole('button', { name: /Delete/ }));
      await w.gone('Chai at the dhaba before the climb.');
    },
  },

  route: {
    what: 'a route recorded while walking, drawn on the map and sent on as a file',
    run: async ({ device, read }) => {
      const w = await device();
      const id = await newJourney(w);
      await w.text('Route');
      await w.sees(/Keep Wayfare open while you record/);
      await w.text('Precise');
      await w.text('Start recording');
      await w.sees('Stop recording');
      await pause(w, 400); // the first position, before the walk
      for (let i = 1; i <= 8; i++) {
        const watching = await w.page.evaluate(n => window.walkTo(32.2432 + n * 0.002, 77.1892 + n * 0.0015, 2050 + n * 20, 60), i);
        expect(watching === 1, `one reader of the position: ${watching}`);
        await pause(w, 150);
      }
      await w.text('Stop recording');
      await w.sees('Route recording stopped');
      await w.sees(/^(2(\.\d)?|1\.9) km$/);
      // Without 3D drawing (a browser on a computer without a graphics card) the route is drawn without a map under it.
      if (await w.page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))) await w.page.locator('canvas.maplibregl-canvas').waitFor({ timeout: 15_000 });
      await pause(w, 800);
      await w.picture('map');
      expect((await w.page.evaluate(() => window.walkTo(33, 78, 100, 60))) === 0, 'nobody reads the position after "Stop"');
      const [sent] = await Promise.all([w.page.waitForEvent('download', { timeout: 8000 }), w.button('Export route (GPX)')]);
      same(sent.suggestedFilename(), 'manali-with-friends.gpx', 'the name of the file');
      const points = read(await sent.path()).match(/<trkpt /g)?.length;
      expect(points >= 8, `the file has the points: ${points}`);
      await w.go(`/trip/${id}?tab=route`);
      await w.sees(/^(2(\.\d)?|1\.9) km$/);
    },
  },

  backup: {
    what: 'cloud backup, and everything back on another phone',
    run: async ({ device, file }) => {
      const cloud = makeCloud(makePerson());
      const w = await device({ cloud });
      await newJourney(w, 'Spiti by road');
      await words(w).fill('First snow of the year.');
      await w.text('Photo');
      await choose(w, () => w.text('Choose from library'), [file('photo.jpg')]);
      await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
      await w.button('Save moment');
      await w.sees('1 moment');
      await w.go('/journal/');
      await w.page.locator('textarea').first().fill('A quiet page of my own.');
      await pause(w, 1500);
      expect(!cloud.calls.some(c => /POST .*(trips|storage)/.test(c)), 'nothing leaves the phone before backup is switched on');
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);
      await w.picture('done');
      const kept = [...cloud.files.entries()].filter(([name]) => name.includes('entry-media') || /\.jpe?g/.test(name));
      expect(kept.length === 1 && kept[0][1].body?.length > 10_000, `the photo is in the account: ${[...cloud.files.keys()]}`);
      expect(cloud.rows('trips').some(t => t.title === 'Spiti by road'), 'the journey is in the account');

      const other = await device({ cloud });
      await other.go('/settings/');
      await other.press(other.page.getByRole('switch', { name: 'Cloud backup' }));
      await other.press(other.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await other.sees(/Backed up/, 30_000);
      await other.go('/');
      await other.sees('Spiti by road');
      await other.text('Spiti by road');
      await other.sees('First snow of the year.');
      await pause(other, 1500);
      const shown = await pictures(other);
      expect(shown.length >= 1 && shown.every(Boolean), `the photo came along: ${shown}`);
      await other.picture('other-phone');
      await other.go('/journal/');
      await pause(other, 800);
      same(await other.page.locator('textarea').first().inputValue(), 'A quiet page of my own.', 'the diary came along');
    },
  },

  partners: {
    what: 'two people in one trip: the invite, the partner’s moment, what each may do, a pause, and leaving',
    run: async ({ device, file }) => {
      const cloud = makeCloud(makePerson('Olga Owner', 'olga'));
      const theirs = makeCloud(makePerson('Pat Partner', 'pat'), { with: cloud });
      const w = await device({ cloud });
      const id = await newJourney(w, 'Goa with friends');
      await saveMoment(w, 'Olga saw the sea.');
      await w.button('Journey options', 400);
      await w.button('Share', 600);
      await w.text('Trip Partners');
      await w.press(w.dialog.getByRole('button', { name: 'Back up and go on' }));
      await w.sees('Invite by username', 20_000);
      await pause(w, 1000);
      const asked = () => cloud.calls.filter(c => c.endsWith('/trip_people')).length;
      const before = asked();
      await pause(w, 2000);
      expect(asked() - before <= 1, `an open sheet asks once, not again and again: ${asked() - before} times in 2 seconds`);
      const box = w.page.getByLabel('Invite by username').last();
      await box.fill('@nobody');
      await w.sees('Send them Wayfare');
      await box.fill('@pat');
      await w.button('Invite Pat');
      await w.sees('invited today');

      const p = await device({ cloud: theirs });
      await p.go('/');
      await p.sees('Olga Owner invited you to be a Trip Partner', 15_000);
      await p.button('Accept');
      await p.press(p.dialog.getByRole('button', { name: 'Back up and join' }));
      await p.sees('Olga saw the sea.', 20_000);
      for (const hers of ['Budget', 'Notes', 'Plan', 'Route', 'Money']) same(await p.page.getByText(hers, { exact: true }).filter({ visible: true }).count(), 0, `${hers} is not for a partner`);
      same(await p.page.getByRole('button', { name: 'Moment options' }).filter({ visible: true }).count(), 0, 'nor is changing her moment');
      await words(p).fill('Pat found crabs.');
      await p.text('Photo');
      await choose(p, () => p.text('Choose from library'), [file('photo.jpg')]);
      await p.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
      await p.button('Save moment');
      await p.sees('2 moments');
      await p.sees('Pat found crabs.');
      await p.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ state: 'detached' });
      await p.go(`/trip/${id}`); // opening again backs up at once
      for (let i = 0; !cloud.rows('entry_media').length; i++) {
        expect(i < 60, 'the partner’s photo never went up');
        await pause(p, 250);
      }

      await w.go(`/trip/${id}`);
      await w.sees('Pat found crabs.', 20_000); // it appears by itself when the backup ends
      await w.sees('Pat added 1 moment today');
      await w.picture('owner');
      const menus = w.page.getByRole('button', { name: 'Moment options' }).filter({ visible: true });
      const tile = menus.nth((await w.page.evaluate(() => document.body.innerText)).indexOf('Pat found crabs.') < (await w.page.evaluate(() => document.body.innerText)).indexOf('Olga saw the sea.') ? 0 : 1);
      await w.press(tile, 500);
      await w.sees('Take out of the trip');
      same(await w.page.getByText(/^(Edit|Delete)/).filter({ visible: true }).count(), 0, 'the owner takes a partner’s moment out, but never changes it');
      await w.go(`/trip/${id}`);

      await w.button('2 people in this trip');
      await w.sees('Partners can add');
      await w.press(w.page.getByRole('switch').first(), 500);
      await p.go(`/trip/${id}`);
      await p.sees('Adding is closed for now', 20_000);
      same(await words(p).count(), 0, 'no box to write in while it is closed');
      await p.picture('paused');

      await w.button('Remove Pat Partner');
      await w.press(w.dialog.getByRole('button', { name: 'Remove, keep moments' }), 800);
      await w.go(`/trip/${id}`);
      await w.sees('Pat found crabs.', 20_000);
      await w.sees('Trip Partner');
      await p.go('/');
      await p.gone('Goa with friends', 20_000);
    },
  },

  offline: {
    what: 'no signal: Wayfare opens, shows the journal and takes a new moment',
    // The offline helper is not in Playwright's Firefox and Safari engines' reach (its network switch stops the helper too).
    only: ['chromium'],
    run: async ({ device, file }) => {
      const w = await device();
      const id = await newJourney(w);
      await words(w).fill('Before the pass.');
      await w.text('Photo');
      await choose(w, () => w.text('Choose from library'), [file('photo.jpg')]);
      await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
      await w.button('Save moment');
      await w.sees('1 moment');
      await w.page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated', null, { timeout: 30_000 });
      w.cloud.offline = true;
      await w.context.setOffline(true);
      await w.go('/');
      await w.sees('Manali with friends');
      await w.go(`/trip/${id}`); // an address without a file of its own
      await w.sees('Before the pass.');
      await pause(w, 800);
      const shown = await pictures(w);
      expect(shown.length >= 1 && shown.every(Boolean), `the photo shows without signal: ${shown}`);
      await saveMoment(w, 'No signal at the top.');
      await w.go(`/trip/${id}`);
      await w.sees('No signal at the top.');
      await w.picture('');
      await w.go('/safety/');
      await w.sees('Emergency contacts');
    },
  },

  windows: {
    what: 'a second window takes over, the first says so, and nothing is lost',
    run: async ({ device }) => {
      const w = await device();
      const id = await newJourney(w);
      await saveMoment(w, 'Written in the first window.');
      await pause(w, 500);
      const second = await w.context.newPage();
      w.watch(second);
      await second.goto(`${w.app}/`);
      await second.getByText('Manali with friends').first().waitFor({ timeout: 15_000 });
      await w.sees('Wayfare is open in another window');
      await w.picture('first');
      await second.close();
      // It opens anew; until then the old page still stands behind the message, with the same words on it.
      await Promise.all([w.page.waitForEvent('load', { timeout: 15_000 }), w.button('Use Wayfare here')]);
      await w.sees('Written in the first window.');
      same(await w.page.getByText('Wayfare is open in another window').count(), 0, 'the message is gone');
      await w.go(`/trip/${id}`);
      await saveMoment(w, 'And one more.');
    },
  },

  early: {
    what: 'words typed at the first moment a page can be touched stay',
    run: async ({ device }) => {
      const w = await device();
      const id = await newJourney(w);
      for (let i = 1; i <= 6; i++) {
        await w.page.goto(`${w.app}/trip/${id}/`);
        await words(w).waitFor({ timeout: 20_000 });
        await w.press(words(w), 0);
        await w.page.keyboard.type(`Try ${i}, letter by letter.`, { delay: 25 });
        await pause(w, 1500);
        same(await words(w).inputValue(), `Try ${i}, letter by letter.`, 'what was typed at once');
        await words(w).fill('');
        await pause(w, 300);
      }
    },
  },

  links: {
    what: 'an address with an id opens its screen, through the site’s not-found page',
    run: async ({ device }) => {
      const w = await device();
      const id = await newJourney(w, 'Hampi');
      await pause(w, 300);
      // Without the offline helper, as on the first visit from a link.
      await w.page.evaluate(async () => Promise.all((await navigator.serviceWorker.getRegistrations()).map(r => r.unregister())));
      await w.go(`/trip/${id}?tab=plan`);
      await w.sees('Plan each day');
      expect(w.page.url().includes(`/trip/${id}`), `the address is the screen's: ${w.page.url()}`);
      await w.go('/settings/');
      await w.sees('Cloud backup');
      await w.button('To Journeys');
      await w.sees('Hampi');
      await w.go('/nowhere-at-all');
      await w.sees('This page doesn\'t exist');
    },
  },

  google: {
    what: 'Continue with Google at ariyoo.app: there and back, signed in, nothing left in the address',
    run: async ({ device, ORIGIN }) => {
      const cloud = makeCloud(makePerson());
      const w = await device({ cloud, signedIn: false, options: { serviceWorkers: 'block' } });
      // This flow is about ariyoo.app's own pages, so they come from there, as far as the browser knows.
      await w.context.route('https://ariyoo.app/**', async route => {
        const url = new URL(route.request().url());
        const answer = await fetch(`${ORIGIN}${url.pathname}${url.search}`);
        await route.fulfill({ status: answer.status, contentType: answer.headers.get('content-type'), body: Buffer.from(await answer.arrayBuffer()) });
      });
      let asked = null;
      await w.context.route('https://accounts.google.com/**', route => {
        asked = new URL(route.request().url()).searchParams;
        const token = `e30.${Buffer.from(JSON.stringify({ nonce: asked.get('nonce') })).toString('base64url')}.sig`;
        return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${asked.get('redirect_uri')}#state=${asked.get('state')}&id_token=${token}&authuser=0`)})</script>` });
      });
      await w.page.goto('https://ariyoo.app/wayfare/app/login/');
      await w.button(/Continue with Google/);
      await w.sees('Where to next?', 20_000);
      same(asked.get('redirect_uri'), 'https://ariyoo.app/wayfare/google/', 'the page Google sends people back to');
      expect(cloud.calls.includes('POST /auth/v1/token'), 'the server checked Google’s answer');
      expect(!/id_token|state=/.test(w.page.url()), `nothing is left in the address: ${w.page.url()}`);
      expect((await w.page.evaluate(() => localStorage.getItem('wayfare-google-trip'))) === null, 'the trip is used up');
      await w.picture('');
    },
  },

  reminders: {
    what: 'reminders go to the calendar, the SOS text to the messages, and the check-in timer rings',
    run: async ({ device, read }) => {
      const w = await device();
      await w.go('/settings/');
      await w.text('Daily reminder');
      await w.press(w.dialog.getByRole('button', { name: '9 pm' }));
      const [sent] = await Promise.all([w.page.waitForEvent('download', { timeout: 8000 }), w.press(w.dialog.getByRole('button', { name: /Apple/ }))]);
      const event = read(await sent.path());
      expect(/DTSTART:\d{8}T210000\r\n/.test(event) && event.includes('RRULE:FREQ=DAILY;COUNT=365') && event.includes('BEGIN:VALARM'), `every evening at nine: ${event}`);
      await w.text('Packing reminders');
      await w.sees('No journey with a start date is coming up.');
      await w.go('/safety/');
      await w.page.getByLabel('Name', { exact: true }).fill('Amma');
      await w.page.getByLabel('Phone', { exact: true }).fill('+91 99999 00000');
      await w.button(/Add contact/);
      await w.sees('Amma');
      await w.sees(/a website can’t ring once it is closed/);
      await w.picture('safety');
      {
        await w.press(w.page.getByRole('button', { name: /^\W*1 h$/ }).last()); // the first one is the live link's
        await w.sees(/Check in by/);
        const rings = await w.page.evaluate(() => JSON.parse(localStorage.getItem('wayfare_web_reminders_v1')).length);
        same(rings, 2, 'one at the time, one 30 minutes later');
        // An hour later.
        await w.go('/');
        await w.page.evaluate(() => {
          const list = JSON.parse(localStorage.getItem('wayfare_web_reminders_v1'));
          localStorage.setItem('wayfare_web_reminders_v1', JSON.stringify(list.map(k => ({ ...k, at: k.at - 3600_000 }))));
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await w.dialog.getByText('Time to check in').waitFor({ timeout: 8000 });
        await w.picture('rings');
        await w.press(w.dialog.getByRole('button', { name: 'Open' }));
        await w.button(/I'm safe/);
        await w.press(w.dialog.getByRole('button', { name: 'No thanks' }));
        await w.gone('Check in by');
        same(await w.page.evaluate(() => localStorage.getItem('wayfare_web_reminders_v1')), '[]', 'nothing rings after "I’m safe"');
      }
    },
  },

  lock: {
    what: 'App lock with the phone’s own fingerprint or face',
    only: ['chromium'], // the only engine with a made-up fingerprint reader
    run: async ({ device }) => {
      const w = await device();
      const tools = await w.context.newCDPSession(w.page);
      await tools.send('WebAuthn.enable');
      const { authenticatorId } = await tools.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'App lock' }));
      await w.page.waitForFunction(() => localStorage.getItem('wayfare_lock_passkey_v1'), null, { timeout: 8000 });
      // Somebody else's finger: it stays shut.
      await tools.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
      await w.go('/');
      await w.sees(/Unlock/);
      await w.picture('shut');
      expect(!(await w.page.getByText('Where to next?').isVisible().catch(() => false)) || (await w.page.getByText(/Unlock/).first().isVisible()), 'the journal is covered');
      await tools.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
      await w.press(w.page.getByRole('button', { name: /Unlock/ }));
      await w.gone('Unlock');
      await w.sees('Where to next?');
    },
  },

  sharing: {
    what: 'the recap picture, and a trip added to the calendar',
    run: async ({ device, file, read }) => {
      const w = await device();
      const id = await newJourney(w);
      await words(w).fill('For the picture.');
      await w.text('Photo');
      await choose(w, () => w.text('Choose from library'), [file('photo.jpg')]);
      await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
      await w.button('Save moment');
      await w.sees('1 moment');
      // No share sheet in a test browser: the picture is saved instead.
      await w.page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }));
      await w.go(`/trip/recap/${id}`);
      await w.sees('Journaled on Wayfare');
      await pause(w, 1000);
      const [sent] = await Promise.all([w.page.waitForEvent('download', { timeout: 20_000 }), w.button(/^.?\s*Share$/)]);
      const picture = await sent.path();
      expect(/\.(png|jpe?g)$/.test(sent.suggestedFilename()), `a picture: ${sent.suggestedFilename()}`);
      expect(read(picture).length > 20_000, 'with something in it');
      await sent.saveAs(new URL(`../../web-smoke/recap-${sent.suggestedFilename()}`, import.meta.url).pathname);
      await w.go(`/trip/wrapped/${id}`);
      await w.sees('Share my journey');
      await w.go('/wrapped');
      await w.sees('Share my year');
    },
  },

  clip: {
    what: 'a video clip, played and still there after opening again',
    run: async ({ device, file, engine }) => {
      const w = await device();
      const id = await newJourney(w);
      await w.text('Photo');
      await choose(w, () => w.text('Choose from library'), [file('clip.webm')]);
      await w.page.getByRole('button', { name: 'Remove video clip 1' }).waitFor({ timeout: 20_000 });
      const stills = () => w.page.evaluate(() => [...document.images].filter(i => /Manipulator|thumb/.test(i.src) && i.naturalWidth > 0).length);
      await pause(w, 800);
      if (engine !== 'webkit') same(await stills(), 1, 'the clip shows a picture while writing');
      await words(w).fill('The river below the bridge.');
      await w.button('Save moment');
      await w.sees('1 moment');
      await w.go(`/trip/${id}`);
      await w.sees('The river below the bridge.');
      await pause(w, 800);
      if (engine !== 'webkit') expect((await stills()) >= 1, 'and in the journal');
      await w.picture('');
      await w.press(w.page.getByLabel(/^Video clip 1 of 1.*play/));
      await w.page.waitForFunction(() => [...document.querySelectorAll('video')].some(v => v.readyState >= 2 && v.videoWidth > 0), null, { timeout: 10_000 }).catch(() => {
        // Safari's test engine may lack the format of this little clip; an iPhone's own clips it knows.
        if (engine !== 'webkit') throw new Error('the clip doesn’t play');
      });
    },
  },

  leaving: {
    what: 'signing out with a video clip that is only here: it can be saved first',
    run: async ({ device, file }) => {
      const w = await device({ cloud: makeCloud(makePerson()) });
      await newJourney(w);
      await w.text('Photo');
      await choose(w, () => w.text('Choose from library'), [file('clip.webm')]);
      await w.page.getByRole('button', { name: 'Remove video clip 1' }).waitFor({ timeout: 20_000 });
      await w.button('Save moment');
      await w.sees('1 moment');
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);
      await w.press(w.page.getByRole('button', { name: /Sign out/ }), 800);
      await w.sees(/kept on this phone only/);
      await w.picture('');
      // The share sheet is the phone's own; a browser without one downloads.
      await w.page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
      const [saved] = await Promise.all([w.page.waitForEvent('download', { timeout: 10_000 }), w.button(/Save them to my phone/)]);
      same(saved.suggestedFilename(), 'wayfare-1.webm', 'the clip itself');
      await w.sees(/^Saved 1 to your phone/);
    },
  },

  pull: {
    what: 'pulling a page down refreshes it, a short pull and a swipe do not',
    // The finger is played through Chrome's own tools.
    only: ['chromium'],
    run: async ({ device }) => {
      const w = await device();
      let asked = 0;
      w.page.on('request', r => (asked += /er-api|frankfurter/.test(r.url()) ? 1 : 0));
      await w.go('/tools/currency/');
      await pause(w, 1500);
      const tools = await w.context.newCDPSession(w.page);
      const pull = async (x, y) => {
        const touch = (type, dx, dy) => tools.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200 + dx, y: 300 + dy }] });
        asked = 0;
        await touch('touchStart', 0, 0);
        for (let i = 1; i <= 12; i++) await touch('touchMove', (x * i) / 12, (y * i) / 12);
        await pause(w, 60);
        const ring = await w.page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('[aria-label=Refreshing]')].map(e => Number(getComputedStyle(e).opacity))));
        if (y > 200) await w.picture('');
        await touch('touchEnd', 0, 0);
        await pause(w, 900);
        return [ring > 0, asked > 0];
      };
      same(await pull(0, 60), [true, false], 'a short pull shows the ring and lets go');
      same(await pull(-180, 20), [false, false], 'a swipe is no pull');
      same(await pull(0, 240), [true, true], 'a real pull refreshes');
    },
  },

  days: {
    what: 'a journey of six days: the grid and order buttons and the days in one line, from the left',
    run: async ({ device }) => {
      const person = makePerson();
      const cloud = makeCloud(person);
      const day = n => new Date(Date.now() - (5 - n) * 86_400_000);
      // The day it is on this test's phone (India), where the date changes five and a half hours before it does here.
      const date = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
      const id = '6d0a7c1e-0000-4000-8000-000000000001';
      const row = { user_id: person.id, created_at: day(0).toISOString(), updated_at: day(0).toISOString() };
      cloud.rows('trips').push({ ...row, id, title: 'Six days in Spiti', trip_type: 'trek', destination: 'Spiti', starts_on: date(day(0)), ends_on: null, status: 'active', visibility: 'private', share_id: null, currency: 'INR', open_to_meet: false });
      for (let n = 0; n < 6; n++) cloud.rows('entries').push({ ...row, id: `6d0a7c1e-0000-4000-8000-00000000001${n}`, trip_id: id, recorded_at: day(n).toISOString(), body: `Words of day ${n + 1}`, mood: null, place_name: null });
      const w = await device({ cloud });
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);
      await w.go(`/trip/${id}`);
      await w.sees('Words of day 6');
      const button = name => w.page.getByRole('button', { name }).filter({ visible: true }).first();
      const row1 = [button('Show photos as a grid'), button(/^Order: /), button('All days'), button('Day 1')];
      await row1[2].scrollIntoViewIfNeeded();
      await w.picture('row');
      const boxes = await Promise.all(row1.map(b => b.boundingBox()));
      expect(boxes.every((b, i) => !i || b.x >= boxes[i - 1].x + boxes[i - 1].width), `one after the other, from the left: ${JSON.stringify(boxes)}`);
      const middles = boxes.map(b => b.y + b.height / 2);
      expect(Math.max(...middles) - Math.min(...middles) <= 1.5, `their middles are in one line: ${middles}`);
      expect(boxes.every(b => Math.abs(b.height - boxes[2].height) <= 2), `they are equally high: ${boxes.map(b => b.height)}`);
      await w.press(row1[1]);
      await pick(w, /Oldest first/);
      await button('Order: oldest first').waitFor({ timeout: 5000 });
      // The button says it at once; the list turns around a moment later.
      let inOrder = false;
      for (let i = 0; i < 25 && !inOrder; i++) {
        const [first, last] = await Promise.all(['Words of day 1', 'Words of day 2'].map(t => w.page.getByText(t).filter({ visible: true }).first().boundingBox()));
        inOrder = !!first && !!last && first.y < last.y;
        if (!inOrder) await pause(w, 200);
      }
      expect(inOrder, 'oldest first: day 1 stands above day 2');
      await w.press(button('Day 2'));
      await w.gone('Words of day 1').catch(() => expect(false, 'one day alone'));
      await w.sees('Words of day 2');
      await w.press(button('All days'));
      await w.press(button('Show photos as a grid'));
      await button('Show moments as a list').waitFor({ timeout: 5000 });
    },
  },

  dark: {
    what: 'the dark theme everywhere, also around the page',
    run: async ({ device }) => {
      const w = await device();
      await w.go('/settings/');
      await w.press(w.page.getByRole('radio', { name: /Dark/ }));
      const id = await newJourney(w);
      await saveMoment(w, 'Stars, all of them.');
      for (const [path, name] of [['/', 'home'], [`/trip/${id}`, 'journey'], ['/settings/', 'settings'], ['/journal/', 'diary']]) {
        await w.go(path);
        await pause(w, 600);
        const [behind, bar] = await w.page.evaluate(() => [getComputedStyle(document.body).backgroundColor, [...document.querySelectorAll('meta[name=theme-color]')].map(m => m.content)]);
        const light = behind.match(/\d+/g).slice(0, 3).map(Number).reduce((a, b) => a + b) / 3;
        expect(light < 60, `${path}: behind the page it is ${behind}`);
        expect(bar.length > 0, 'the browser’s own bar has a colour');
        await w.picture(name);
      }
    },
  },

  screens: {
    what: 'every screen opens by its address without an error, on a phone and on a computer',
    run: async ({ device }) => {
      for (const computer of [false, true]) {
        const w = await device({ computer });
        const id = await newJourney(w);
        await saveMoment(w, 'A line.');
        for (const [path, says] of [
          ['/', 'Manali with friends'], ['/journal/', 'My diary'], ['/profile/', 'Places visited'], ['/settings/', 'Appearance'], ['/safety/', 'Live location'], ['/find/', /Search/], ['/passport/', /India|Passport/], ['/badges/', /First Steps/],
          ['/feedback/', /feedback/i], ['/tools/currency/', 'Currency converter'], ['/profile/edit/', 'Edit profile'], ['/trips/ongoing', 'Manali with friends'], [`/trip/edit/${id}`, 'Edit journey'], [`/trip/cover/${id}`, 'Cover picture'], [`/trip/${id}?tab=budget`, 'Add expense'], [`/trip/${id}?tab=pack`, 'Packing list'], [`/trip/${id}?tab=plan`, 'Add a day'],
        ]) {
          await w.go(path);
          await w.sees(says).catch(e => { throw new Error(`${path} on a ${computer ? 'computer' : 'phone'}: ${e.message}`); });
        }
        if (computer) {
          await w.go(`/trip/${id}?tab=route`);
          await w.sees(/Record your route on your phone/);
          await w.go('/');
          await w.sees(/saved on this computer only/);
          await w.picture('computer');
        }
      }
    },
  },
};
