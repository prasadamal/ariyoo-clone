// What the browser test does (scripts/web-smoke.mjs). Each flow has a Wayfare of its own.
import { rmSync, truncateSync, writeFileSync } from 'node:fs';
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
/** Photos or a clip for the moment being written. An iPhone shows its own menu for that, so Wayfare must not ask before it. */
async function addToMoment(w, files) {
  if (/Android/.test(await w.page.evaluate(() => navigator.userAgent))) {
    await w.text('Photo');
    await w.sees('Choose from library');
    return choose(w, () => w.text('Choose from library'), files);
  }
  await choose(w, () => w.text('Photo'), files);
  same(await w.page.getByText('Choose from library').count(), 0, 'the phone asks by itself: a question of ours is the same one twice');
}
/** A finger over the glass, sideways. Only Chromium lets a test do that. */
async function finger(w, from, to, y, steps = 10) {
  w.tools ??= await w.context.newCDPSession(w.page);
  await w.tools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
  for (let i = 1; i <= steps; i++) {
    await w.tools.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + ((to - from) * i) / steps, y }] });
    await pause(w, 16);
  }
  await w.tools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(w, 900);
}
/** A finger that holds `from` until it is lifted, goes to `to`, and lets go there. `seen`: a look at the page before that. */
async function holdAndDrag(w, from, to, seen, steps = 14) {
  w.tools ??= await w.context.newCDPSession(w.page);
  const touch = (type, at) => w.tools.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  await touch('touchStart', from);
  await pause(w, 420);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
    await pause(w, 24);
  }
  await pause(w, 120);
  await seen?.();
  await touch('touchEnd');
  await pause(w, 400);
}
/** The test photo as a camera would have written it at `clock` ("10:30"), yesterday or `daysAgo` days ago. */
function photoTakenAt(jpeg, clock, daysAgo = 1) {
  const day = new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).replaceAll('-', ':');
  const tiff = Buffer.alloc(64);
  tiff.write('II', 0, 'latin1');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  const entry = (at, tag, type, count, value) => { tiff.writeUInt16LE(tag, at); tiff.writeUInt16LE(type, at + 2); tiff.writeUInt32LE(count, at + 4); tiff.writeUInt32LE(value, at + 8); };
  tiff.writeUInt16LE(1, 8);
  entry(10, 0x8769, 4, 1, 26);
  tiff.writeUInt16LE(1, 26);
  entry(28, 0x9003, 2, 20, 44);
  tiff.write(`${day} ${clock}:00\0`, 44, 'latin1');
  const head = Buffer.from([0xff, 0xe1, 0, 0, ...Buffer.from('Exif\0\0', 'latin1')]);
  head.writeUInt16BE(head.length - 2 + tiff.length, 2);
  return { name: `${clock.replace(':', '')}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.concat([jpeg.subarray(0, 2), head, tiff, jpeg.subarray(2)]) };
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

  computer: {
    what: 'the welcome pages on a computer: each fits into Wayfare’s column, one after the other',
    run: async ({ device }) => {
      const w = await device({ signedIn: false, computer: true });
      await w.go('/');
      const inColumn = async title => {
        await w.sees(title);
        await pause(w, 700);
        const [page, box] = await Promise.all([w.page.evaluate(() => { const b = document.body.getBoundingClientRect(); return [b.left, b.right]; }), w.page.getByText(title).filter({ visible: true }).first().boundingBox()]);
        expect(box.x >= page[0] - 1 && box.x + box.width <= page[1] + 1, `"${title}" is inside the column: ${JSON.stringify(box)} in ${page}`);
      };
      await inColumn('Every trip, kept as it happened');
      await w.picture('first');
      await w.text(/^(Next|Continue)$/);
      await pause(w, 900);
      same(await w.page.getByText('Every trip, kept as it happened').evaluate(n => n.getBoundingClientRect().right <= document.body.getBoundingClientRect().left + 1), true, 'the first page has gone all the way');
      await w.picture('second');
    },
  },

  journey: {
    what: 'a journey with photos, a mood, a voice note and a place, all there after opening again',
    run: async ({ device, engine, file }) => {
      const w = await device();
      const id = await newJourney(w);
      await words(w).fill('Chai at the dhaba before the climb.');
      await addToMoment(w, [file('photo.jpg')]);
      await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
      await w.text('Mood');
      await pick(w, /Cold/);
      // Only Chromium has a made-up microphone.
      if (engine === 'chromium') {
        await w.text('Voice', 1500);
        await w.text(/tap to stop/);
        // The note itself: "record a voice note" stands on the page of an empty journal anyway, and until it is kept the pin rests.
        await w.sees(/^Voice note$/);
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

  places: {
    what: 'where a journey goes: ideas in the empty box, places all over the world, the place’s currency, and places visited',
    run: async ({ device }) => {
      const w = await device();
      const box = () => w.page.getByLabel('Going to').first();
      const title = () => w.page.getByPlaceholder('Name your journey');
      const offered = name => w.page.getByRole('button', { name }).filter({ visible: true }).first();
      await w.go('/trip/new/');
      await w.press(box(), 0);
      await offered(/^Bali/).waitFor({ timeout: 8000 });
      await w.picture('ideas');
      // Two places with one name: the country stands beside each.
      await box().fill('granada');
      await offered(/^Granada\s+Nicaragua/).waitFor({ timeout: 5000 });
      await w.sees('Granada · Spain');
      await w.picture('two-granadas');
      await w.press(offered(/^Granada\s+Nicaragua/));
      same(await box().inputValue(), 'Granada, Nicaragua', 'the box says which Granada');
      same(await title().inputValue(), 'Granada', 'the journey is called after the place');
      expect(!(await offered(/^Granada\s+Spain/).count()), 'after a tap nothing more is offered');
      await w.sees('Granada · Nicaragua');
      await w.text(/^More/);
      await w.page.getByText('NIO', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
      await w.sees('Expected budget (NIO, optional)');
      await w.picture('currency');
      // Going on to somewhere it doesn't know: nothing of Granada stays.
      await box().fill('Kukke, Karnataka');
      await w.sees('Expected budget (INR, optional)');
      same(await title().inputValue(), '', 'the title goes with it');
      // Several places: the journey is called what was typed.
      await box().fill('Rome, Florence, Venice');
      same(await title().inputValue(), 'Rome, Florence, Venice', 'the title is all three');
      await w.sees('Expected budget (EUR, optional)');
      // Without accents, in small letters.
      await box().fill('sao paulo');
      await w.sees('São Paulo · Brazil');
      same(await title().inputValue(), 'São Paulo', 'named as it is written there');
      await w.press(w.page.getByRole('switch', { name: 'No end date yet' }));
      await w.text('Create journey');
      await w.sees('Your first moment');
      // The journey has begun: Brazil is among the places visited, with São Paulo in it.
      await w.go('/profile/');
      await w.sees('Brazil', 20_000);
      await w.sees('1 place');
      await w.sees('São Paulo');
      await w.picture('visited');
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
      await addToMoment(w, [file('photo.jpg')]);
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
      let shown = [];
      for (let i = 0; i < 40 && !(shown.length && shown.every(Boolean)); i++) { await pause(other, 250); shown = await pictures(other); } // up to ten seconds: a busy computer needs them
      expect(shown.length >= 1 && shown.every(Boolean), `the photo came along: ${shown}`);
      await other.picture('other-phone');
      await other.go('/journal/');
      await pause(other, 800);
      same(await other.page.locator('textarea').first().inputValue(), 'A quiet page of my own.', 'the diary came along');
    },
  },

  limits: {
    what: 'how much a moment and a page hold, and a clip that is too big: said clearly, and nothing else is lost',
    run: async ({ device, file, OUT, engine }) => {
      const w = await device();
      await newJourney(w);
      await words(w).fill('One photo at first.');
      await addToMoment(w, [file('photo.jpg')]);
      await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
      await w.button('Save moment');
      await w.sees('1 moment');
      const addMore = async files => {
        await w.press(w.page.getByRole('button', { name: 'Moment options' }), 700);
        const add = () => w.press(w.page.getByText('Add photos', { exact: true }));
        if (!/Android/.test(await w.page.evaluate(() => navigator.userAgent))) return choose(w, add, files);
        await add();
        await w.sees('Choose from library');
        await choose(w, () => w.text('Choose from library'), files);
      };
      // Written down by the page itself: nine small photos are in after a fifth of a second, and waitFor looks twice a second.
      await w.page.evaluate(() => {
        const said = (window.__adding = []);
        const look = () => {
          for (const el of document.querySelectorAll('div, span')) {
            if (!el.childElementCount && /^Adding /.test(el.textContent) && el.checkVisibility() && el.getClientRects().length) said.push(el.textContent);
          }
        };
        new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      await addMore(Array.from({ length: 12 }, () => file('photo.jpg')));
      await w.sees('Up to 9 photos at once: the last 3 are not added.');
      await w.page.getByLabel(/^Photo 1 of 10,/).filter({ visible: true }).first().waitFor({ timeout: 20_000 });
      const said = await w.page.evaluate(() => window.__adding);
      expect(said.length > 0, 'its tile says that photos are on their way');
      expect(said.includes('Adding 9 of 9…'), `and how many are in: ${said}`);
      await w.press(w.page.getByRole('button', { name: 'Moment options' }), 700);
      await w.press(w.page.getByText('Add photos', { exact: true }));
      await w.sees(/This moment is full/);
      await w.picture('full');

      // 160 MB that nobody has to send anywhere: an empty file of that size.
      const huge = `${OUT}/${engine}-huge.webm`;
      writeFileSync(huge, '');
      truncateSync(huge, 160 * 1024 * 1024);
      try {
        await addToMoment(w, [huge, file('photo.jpg')]);
        await w.sees(/over 150 MB/);
        await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
        const kept = await w.page.evaluate(async () => (await (await caches.open('wayfare-files')).keys()).filter(r => /\.webm$/.test(r.url)).length);
        same(kept, 0, 'it was not copied first');
      } finally {
        rmSync(huge, { force: true });
      }

      await w.go('/journal/');
      const box = w.page.locator('textarea').first();
      await box.waitFor();
      const addToPage = () => w.press(w.page.getByRole('button', { name: 'Add a photo where you are writing' }));
      const twelve = Array.from({ length: 12 }, () => file('photo.jpg'));
      if (/Android/.test(await w.page.evaluate(() => navigator.userAgent))) {
        await addToPage();
        await w.sees('Choose from library');
        await choose(w, () => w.text('Choose from library'), twelve);
      } else await choose(w, addToPage, twelve);
      await w.sees('Up to 10 photos at once: the last 2 are not added.');
      await w.page.getByRole('button', { name: 'Add a photo where you are writing' }).filter({ visible: true }).waitFor({ timeout: 20_000 });
      const shown = w.visible(w.page.locator('img[src*="/_files/"]'));
      for (let i = 0; (await shown.count()) < 10; i++) {
        expect(i < 80, `ten photos on the page, not ${await shown.count()}`);
        await pause(w, 100);
      }
      // Further down the page a picture is loaded when it comes near.
      for (let i = 0; i < 10; i++) {
        await shown.nth(i).scrollIntoViewIfNeeded();
        await w.page.waitForFunction(n => { const img = [...document.querySelectorAll('img[src*="/_files/"]')].filter(e => e.getBoundingClientRect().width)[n]; return img?.complete && img.naturalWidth > 0; }, i, { timeout: 10_000 });
      }
      await w.picture('page');
    },
  },

  narrow: {
    what: 'the narrowest phone: no number or name is cut off, small buttons can be hit beside them; on a computer a menu opens at its button',
    run: async ({ device, file }) => {
      const w = await device({ cloud: makeCloud(makePerson('Annapoorneshwari Venkataraghavan')), options: { viewport: { width: 320, height: 640 }, screen: { width: 320, height: 640 } } });
      const whole = async (what, where) => {
        const [has, needs] = await w.visible(w.page.getByText(what)).first().evaluate(e => [e.clientWidth, e.scrollWidth]);
        expect(needs <= has, `${where} is cut off: ${what}, ${has} of ${needs}`);
      };
      await w.go('/');
      await w.sees('Annapoorneshwari');
      await whole('Annapoorneshwari', 'the name on Journeys');
      await w.go('/safety/');
      await w.sees('1363');
      for (const number of ['112', '108', '1363']) await whole(number, 'an emergency number');
      await w.go('/tools/currency/');
      await w.page.locator('input').first().fill('123456789012');
      await w.sees(/is about/);
      await pause(w, 300);
      await whole(/^[^0-9]*[0-9][0-9,.]{12,}$/, 'a large sum');
      await w.picture('sum');
      const id = await newJourney(w);
      await w.go(`/trip/${id}?tab=plan`);
      await w.sees('Add a day');
      await pause(w, 400);
      const tab = await w.visible(w.page.getByRole('button', { name: 'Plan', exact: true })).first().boundingBox();
      expect(tab.x >= 0 && tab.x + tab.width <= 305, `the open tab is in sight: ${tab.x} to ${tab.x + tab.width}`);

      await w.go(`/trip/${id}`);
      await addToMoment(w, [file('photo.jpg'), file('photo.jpg')]);
      const remove = w.visible(w.page.getByRole('button', { name: /^Remove photo/ }));
      await remove.nth(1).waitFor({ timeout: 15_000 });
      const at = await remove.first().boundingBox();
      if (w.computer) await w.page.mouse.click(at.x - 6, at.y + at.height + 6);
      else await w.page.touchscreen.tap(at.x - 6, at.y + at.height + 6);
      await w.page.waitForFunction(() => document.querySelectorAll('[aria-label^="Remove photo"]').length === 1, null, { timeout: 5000 });

      const c = await device({ computer: true });
      await newJourney(c);
      const button = await c.visible(c.page.getByRole('button', { name: 'Add a mood' })).first().boundingBox();
      await c.button('Add a mood');
      const item = c.visible(c.page.getByRole('menuitem', { name: /Calm/ })).first();
      await item.waitFor();
      await pause(c, 500);
      const menu = await item.boundingBox();
      expect(Math.abs(menu.x - button.x) < 24, `the menu opens at its button: ${menu.x}, not ${button.x}`);
      await c.picture('menu');
      await c.press(item, 400);
      await c.sees('Calm');
    },
  },

  'cloud-photos': {
    what: 'photos added on another phone: they say that they are loading, come once only, are there without signal, and say when they can’t be loaded',
    run: async ({ device, file, engine }) => {
      const cloud = makeCloud(makePerson());
      const backUp = async w => {
        await w.go('/settings/');
        await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
        await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
        await w.sees(/Backed up/, 30_000);
      };
      const first = await device({ cloud });
      await newJourney(first, 'Spiti by road');
      await words(first).fill('Three from the pass.');
      await addToMoment(first, [file('photo.jpg'), file('photo.jpg'), file('photo.jpg')]);
      await first.page.getByRole('button', { name: 'Remove photo 3' }).waitFor({ timeout: 20_000 });
      await first.button('Save moment');
      await first.sees('1 moment');
      await backUp(first);

      const photos = () => cloud.calls.filter(c => /^GET .*sign\/entry-media/.test(c));
      const there = async w => (await pictures(w)).filter(Boolean).length;
      const until = async (what, yes, ms = 15_000) => {
        for (const end = Date.now() + ms; !(await yes()); ) {
          expect(Date.now() < end, what);
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      };

      const w = await device({ cloud });
      await backUp(w);
      cloud.pictures.wait = 2500;
      const open = async () => {
        await w.go('/');
        await w.text('Spiti by road');
        await w.sees('Three from the pass.');
      };
      await open();
      const loading = w.page.getByLabel('Loading the photo').filter({ visible: true });
      await loading.first().waitFor({ timeout: 5000 });
      expect((await loading.count()) >= 2, 'each photo has its place, and says that it is on its way');
      await w.picture('loading');
      await until('the photos came', async () => (await there(w)) >= 4, 20_000);
      // A picture counts as loaded a moment before the page is told so and draws it: Firefox's engine shows that moment.
      await until('and no wheel is left', async () => !(await loading.count()), 3000);
      const names = photos();
      expect(new Set(names).size === names.length, `each photo is downloaded once, also the one on the cover: ${names}`);

      // Opened again: from what this browser kept, whatever the new passes are.
      await open();
      await until('the kept photos show', async () => (await there(w)) >= 4, 2000);
      same(photos().length, names.length, 'nothing is downloaded a second time');
      // Safari's and Firefox's engines: only the server is out of reach (see the offline flow).
      cloud.offline = true;
      if (engine === 'chromium') await w.context.setOffline(true);
      await open();
      await until('also without signal', async () => (await there(w)) >= 4, 8000);
      await w.picture('no-signal');
      await w.context.setOffline(false);
      cloud.offline = false;

      // The journals go, and so do these.
      const kept = () => w.page.evaluate(async () => (await caches.has('wayfare-seen-photos')) && (await (await caches.open('wayfare-seen-photos')).keys()).length);
      same(await kept(), names.length, 'kept in the browser');
      expect((await w.page.evaluate(async () => (await (await caches.open('wayfare-seen-photos')).keys()).map(k => k.url))).every(u => !u.includes('token')), 'without their passes');
      await w.go('/settings/');
      await w.press(w.page.getByRole('button', { name: /Sign out/ }), 800);
      await w.press(w.page.getByRole('button', { name: /remove from phone/ }), 1500);
      await until('the kept photos went with the journals', async () => !(await kept()));

      // A phone that can't get them.
      cloud.pictures.wait = 0;
      cloud.pictures.refuse = true;
      const third = await device({ cloud });
      await backUp(third);
      await third.go('/');
      await third.text('Spiti by road');
      await third.sees('Three from the pass.');
      await pause(third, 1200);
      await third.picture('refused');
      await third.press(third.page.getByLabel(/^Photo 1 of 3/).filter({ visible: true }).first(), 600);
      await third.sees('This photo could not be loaded.');
      await third.picture('refused-large');
      cloud.pictures.refuse = false;
      await third.text('Try again');
      await until('tried again, it shows, and so do the others', async () => (await there(third)) >= 4);
      await until('nothing says no any more', async () => !(await third.page.getByText(/could not be loaded/).count()), 6000);
    },
  },

  'weak-signal': {
    what: 'a signal so weak that rates and weather never answer: what is on the phone shows at once, and numbers are never made up',
    run: async ({ device }) => {
      const w = await device();
      const id = await newJourney(w);
      await saveMoment(w, 'Tea at the pass.');
      // From here on they are asked and never answer. The rates kept are a year old.
      let asked = 0;
      for (const host of ['open.er-api.com', 'api.frankfurter.dev', '*.open-meteo.com']) await (w.net ?? w.context).route(`https://${host}/**`, () => void asked++);
      await w.page.evaluate(() => localStorage.setItem('wayfare_fx_rates_v1', JSON.stringify({ rates: { USD: 1, INR: 80, NPR: 128 }, fetchedAt: '2026-01-01T00:00:00.000Z', source: 'ExchangeRate-API' })));
      const soon = async (path, what) => {
        await w.go(path);
        const since = Date.now();
        await w.sees(what, 4000);
        return Date.now() - since;
      };
      await soon('/', 'Manali with friends');
      expect(asked > 0, 'newer rates were asked for beside it');
      await w.picture('journeys');
      await soon('/trips/ongoing/', 'Manali with friends');
      await soon(`/trip/${id}/`, 'Tea at the pass.');
      await soon('/tools/currency/', '1 INR = 1.60 NPR');
      await w.picture('converter');
      // None kept: it says that it is waiting, not that there are none.
      await w.page.evaluate(() => localStorage.removeItem('wayfare_fx_rates_v1'));
      await soon('/tools/currency/', 'Getting the exchange rates…');
      same(await w.page.getByText(/Go online once/).count(), 0, 'not yet a word about going online');
      await soon('/', 'Manali with friends');
      await w.go('/find/');
      await w.page.getByPlaceholder(/Search moments/).fill('tea');
      await w.sees('Tea at the pass.');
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
      // In the journey's menu, and in Share.
      await w.button('Journey options', 400);
      await w.sees('Trip Partners');
      await w.picture('menu');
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
      await addToMoment(p, [file('photo.jpg')]);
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
      await addToMoment(w, [file('photo.jpg')]);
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

  news: {
    what: 'News from Wayfare: offered under a message, switched on and off in Settings, shown when Wayfare is closed',
    only: ['chromium'], // the test plays the push service through Chrome's own tools
    wholeBrowser: true, // the smaller Chrome that Playwright takes otherwise turns every notification down
    run: async ({ device, ORIGIN }) => {
      const cloud = makeCloud(makePerson());
      cloud.rpc.current_announcement = () => [{ id: 1, message: 'Video clips are here.', tone: 'info' }];
      const w = await device({ cloud });
      // A test browser has no push service, so its address is made up.
      await w.context.addInitScript(() => {
        const bytes = text => Uint8Array.from(text, c => c.charCodeAt(0)).buffer;
        const made = key => ({
          endpoint: 'https://fcm.googleapis.com/fcm/send/test', options: { applicationServerKey: Uint8Array.from(key).buffer },
          getKey: which => bytes(which === 'auth' ? 'sixteen bytes ok' : 'p'.repeat(65)), unsubscribe: async () => (localStorage.removeItem('test-signed'), true),
        });
        const signed = () => JSON.parse(localStorage.getItem('test-signed') || 'null');
        PushManager.prototype.getSubscription = async () => (signed() ? made(signed()) : null);
        PushManager.prototype.subscribe = async o => (localStorage.setItem('test-signed', JSON.stringify([...o.applicationServerKey])), made(signed()));
      });
      const offer = () => w.visible(w.page.getByRole('button', { name: 'Send me news like this as a notification' }));
      const news = () => w.visible(w.page.getByRole('switch', { name: 'News from Wayfare' }));
      const tokens = () => cloud.rows('push_tokens').map(t => [t.platform, t.token.startsWith('webpush:') && JSON.parse(Buffer.from(t.token.slice(8), 'base64url')).e]);
      await w.go('/');
      await w.sees('Video clips are here.');
      await w.picture('offered');
      same(tokens(), [], 'nobody is signed up unasked');
      await w.press(offer());
      await w.sees('You’ll hear from Wayfare when it matters.');
      same(tokens(), [['web', 'https://fcm.googleapis.com/fcm/send/test']], 'the server knows this browser');
      same(await offer().count(), 0, 'nobody is asked twice');
      await w.sees('Video clips are here.');

      await w.go('/settings/');
      await news().waitFor();
      expect(await news().isChecked(), 'Settings shows that it is on');
      await w.picture('settings');
      await w.press(news(), 500);
      expect(!(await news().isChecked()), 'and switches it off');
      same(tokens(), [], 'the server forgets this browser');
      await w.press(news(), 500);
      expect(await news().isChecked() && tokens().length === 1, 'and on again');
      // Switched off without a signal: the server hears of it the next time.
      cloud.offline = true;
      await w.press(news(), 500);
      expect(!(await news().isChecked()) && tokens().length === 1, 'off here, and the server can’t know yet');
      cloud.offline = false;
      await w.go('/settings/');
      await pause(w, 1500);
      same([await news().isChecked(), tokens()], [false, []], 'now it knows');

      // Safari on an iPhone has none until Wayfare is on the Home Screen: it says so, and offers nothing it can't do.
      const other = makeCloud(makePerson());
      other.rpc.current_announcement = cloud.rpc.current_announcement;
      const iPhone = await device({ cloud: other, options: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' } });
      await iPhone.go('/');
      await iPhone.sees('Video clips are here.');
      same(await iPhone.page.getByText('Send me news like this').count(), 0, 'no offer in Safari');
      await iPhone.go('/settings/');
      await iPhone.sees(/works once Wayfare is on your Home Screen/);
      await iPhone.picture('iphone');

      // A message from the owner, as the push service hands it over.
      const tools = await w.context.newCDPSession(w.page);
      let registrationId = null;
      tools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => (registrationId = registrations.find(r => !r.isDeleted)?.registrationId ?? registrationId));
      await tools.send('ServiceWorker.enable');
      for (let i = 0; i < 50 && registrationId === null; i++) await pause(w, 100);
      const shown = () => w.page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => [n.title, n.body, n.tag]));
      const push = async data => {
        await tools.send('ServiceWorker.deliverPushMessage', { origin: ORIGIN, registrationId, data });
        await pause(w, 700);
      };
      await push(JSON.stringify({ title: 'Video clips are here', body: 'Add one to any moment.' }));
      same(await shown(), [['Video clips are here', 'Add one to any moment.', 'wayfare-news']], 'it shows on the phone');
      await push('not what we send');
      same(await shown(), [['Wayfare', 'Something is new in Wayfare.', 'wayfare-news']], 'one that can’t be read still shows, in the last one’s place');
      const before = w.page.url();
      await w.context.serviceWorkers()[0].evaluate(async () => self.dispatchEvent(new NotificationEvent('notificationclick', { notification: (await self.registration.getNotifications())[0] })));
      await pause(w, 700);
      same([await shown(), w.page.url()], [[], before], 'a tap closes it and leaves the open page alone');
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

  sorting: {
    what: 'photos of three times become three moments: moved, joined, added to, kept through a reload, or just one moment',
    run: async ({ device, engine, file, bytes }) => {
      const jpeg = bytes(file('photo.jpg'));
      const day = ['10:30', '10:32', '10:34', '11:30', '11:32', '11:34', '12:00'].map(clock => photoTakenAt(jpeg, clock));
      const cloud = makeCloud(makePerson());
      const w = await device({ cloud });
      const id = await newJourney(w);
      const photo = clock => w.page.getByRole('button', { name: new RegExp(`^Photo \\d+, ${clock}`) }).filter({ visible: true });
      const middle = async l => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      /** How many photos each moment has, top to bottom. */
      const cards = () => w.page.evaluate(() => [...document.querySelectorAll('textarea')].filter(t => /^What happened, /.test(t.getAttribute('aria-label') ?? '') && t.getClientRects().length).map(t => {
        let card = t.parentElement;
        while (!card.querySelector('[role=heading],h1,h2')) card = card.parentElement;
        return `${card.querySelector('[role=heading],h1,h2').textContent} ${card.querySelectorAll('[aria-label^="Photo "]').length}`;
      }));
      const are = async (wanted, what) => {
        for (let i = 0; i < 40 && JSON.stringify(await cards()) !== JSON.stringify(wanted); i++) await pause(w, 100);
        same(await cards(), wanted, what);
      };

      // One stop: no question about it.
      await words(w).fill('Chai on the way.');
      await addToMoment(w, day.slice(0, 2));
      await w.page.getByRole('button', { name: 'Remove photo 2' }).waitFor({ timeout: 15_000 });
      await addToMoment(w, day.slice(2));
      await w.sees('7 photos, sorted by time', 20_000);
      await are(['10:30 am 3', '11:30 am 3', '12:00 pm 1'], 'three moments');
      // The tiles are small pictures: thirty photos as the camera took them fill an iPhone's memory.
      const tiles = () => w.page.evaluate(() => [...document.querySelectorAll('[aria-label^="Photo "] img')].filter(i => i.getClientRects().length).map(i => (i.complete ? Math.min(i.naturalWidth, i.naturalHeight) : 0)));
      for (let i = 0; i < 100 && !((await tiles()).length === 7 && (await tiles()).every(Boolean)); i++) await pause(w, 100);
      same(await tiles(), Array(7).fill(240), 'seven small pictures');
      // Made smaller in the background, straight to where the journal keeps them: Save copies nothing.
      const stored = () => w.page.evaluate(async () => (await (await caches.open('wayfare-files')).keys()).map(r => r.url.split('/_files/')[1].replace(/ready-.*/, 'ready')));
      same(await stored(), Array(7).fill('documents/journal/ready'), 'each photo is kept once');
      same(await w.page.getByLabel('What happened, 10:30 am').inputValue(), 'Chai on the way.', 'the words went with their photos');
      await pause(w, 500);
      await w.picture('moments');

      // By a tap, which every phone and every reader can do.
      await w.press(photo('10:34'));
      await w.button('Move to 11:30 am');
      await w.sees('Moved to 11:30 am');
      await are(['10:30 am 2', '11:30 am 4', '12:00 pm 1'], 'moved by a tap');
      await w.button('Undo');
      await are(['10:30 am 3', '11:30 am 3', '12:00 pm 1'], 'and back');
      await w.button('Join 12:00 pm with 11:30 am');
      await are(['10:30 am 3', '11:30 am 4'], 'joined');
      await w.button('Undo');

      // Held and dragged. Only Chromium lets a test do that with a finger.
      if (engine === 'chromium') {
        await holdAndDrag(w, await middle(photo('10:32')), await middle(photo('11:32')), () => w.picture('dragging'));
        await w.sees('Moved to 11:30 am');
        await are(['10:30 am 2', '11:30 am 4', '12:00 pm 1'], 'dragged to another moment');
        const between = await middle(w.page.getByRole('button', { name: 'Join 11:30 am with 10:30 am' }));
        await holdAndDrag(w, await middle(photo('10:34')), { x: 200, y: between.y }, () => w.sees('New moment at 10:34 am'));
        await are(['10:30 am 1', '10:34 am 1', '11:30 am 4', '12:00 pm 1'], 'dragged between two moments');
        await w.button('Undo');
        await w.press(photo('10:32'));
        await w.button('Move to 10:30 am');
        await are(['10:30 am 3', '11:30 am 3', '12:00 pm 1'], 'as at first');
      }

      // The floating menu of the last moment.
      await w.button(/^Add mood, photo.*12:00 pm$/);
      await w.button('Add a mood, 12:00 pm', 300);
      await w.picture('menu');
      await w.press(w.page.getByText(/Wow/));
      await w.button('Add money spent, 12:00 pm', 500);
      await w.dialog.or(w.page.locator('body')).getByLabel(/^Amount/).filter({ visible: true }).first().fill('240');
      await w.button('Add to moment', 600);
      await w.button('Add a place, 12:00 pm', 500);
      await w.page.getByRole('textbox', { name: 'Place' }).filter({ visible: true }).first().fill('Triund');
      await w.button('Add place', 600);
      await w.sees('Triund');
      await w.picture('added');
      await w.button('Close the menu, 12:00 pm');
      await w.page.getByLabel('What happened, 12:00 pm').fill('At the top.');

      // All in one, and back: nothing is lost.
      await w.press(w.page.getByRole('tab', { name: 'Just 1 moment' }));
      await w.sees('7 photos, one moment');
      await are(['10:30 am 7'], 'just one moment');
      same(await w.page.getByLabel('What happened, 10:30 am').inputValue(), 'Chai on the way.\nAt the top.', 'with all its words');
      await w.press(w.page.getByRole('tab', { name: '3 moments' }));
      await are(['10:30 am 3', '11:30 am 3', '12:00 pm 1'], 'and three again');

      // The page is closed by the phone and opened again.
      await pause(w, 900);
      await w.go(`/trip/${id}`);
      await w.sees('7 photos, sorted by time', 20_000);
      await are(['10:30 am 3', '11:30 am 3', '12:00 pm 1'], 'still there');
      same(await w.page.getByLabel('What happened, 12:00 pm').inputValue(), 'At the top.', 'with what was written');
      await w.sees('Triund');

      await w.button('Save 3 moments');
      await w.sees('3 moments added', 30_000);
      await w.sees('Chai on the way.');
      await w.sees('At the top.');
      await w.sees('3 moments');
      same(await stored(), Array(7).fill('documents/journal/ready'), 'and still once');
      same(await words(w).inputValue(), '', 'the moment box is empty');
      // Seven photos and the cover. Those below the screen load when they are scrolled to (Safari and Firefox wait longer than
      // Chrome), so this goes down to each one that is not drawn yet; one that never comes is a fault.
      let shown = [];
      for (let i = 0; i < 50 && !(shown.length >= 7 && shown.every(Boolean)); i++) {
        const next = shown.indexOf(false);
        if (next >= 0) await w.page.evaluate(n => [...document.images].filter(i => /\/_files\/|^blob:|entry-media/.test(i.src))[n]?.scrollIntoView({ block: 'center' }), next);
        await pause(w, 200);
        shown = await pictures(w);
      }
      expect(shown.length >= 7 && shown.every(Boolean), `the photos are in the journal: ${shown}`);
      await w.picture('journal');
      await w.go(`/trip/${id}`);
      await w.sees('At the top.');
      await pause(w, 1200);
      expect(!(await w.page.getByText('sorted by time').count()), 'nothing is offered twice');

      // What the account gets: three moments at their times, each with its photos in the order taken.
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);
      const clock = iso => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
      const kept = [...cloud.rows('entries')].filter(e => !e.deleted_at).sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
      const files = cloud.rows('entry_media').filter(m => !m.deleted_at);
      same(kept.map(e => [clock(e.recorded_at), e.body, files.filter(m => m.entry_id === e.id).length]), [['10:30', 'Chai on the way.', 3], ['11:30', '📷', 3], ['12:00', 'At the top.', 1]], 'in the account');
      same([kept[2].mood, kept[2].place_name], ['😮 Wow', 'Triund'], 'with mood and place');
      same(cloud.rows('expenses').filter(e => !e.deleted_at).map(e => [Number(e.amount), e.entry_id === kept[2].id]), [[240, true]], 'and the money');
    },
  },

  cover: {
    what: 'editing a journey shows the cover it has now; it is cropped, kept, and changed to a collage without losing what was typed',
    run: async ({ device, engine, file, bytes }) => {
      const jpeg = bytes(file('photo.jpg'));
      const cloud = makeCloud(makePerson());
      const w = await device({ cloud });
      const id = await newJourney(w);
      await addToMoment(w, ['10:30', '10:32', '10:34'].map(clock => photoTakenAt(jpeg, clock)));
      await w.page.getByRole('button', { name: 'Remove photo 3' }).waitFor({ timeout: 15_000 });
      await w.button('Save moment');
      await w.sees('1 moment');
      /** The pictures of the cover on this page, and how much larger than its frame each is drawn. */
      const covers = () => w.page.evaluate(() => [...document.images].filter(i => /\/_files\//.test(i.src) && i.getClientRects().length).map(i => {
        // The narrowest thing around it that cuts it off.
        let seen = Infinity;
        for (let at = i.parentElement; at; at = at.parentElement) if (getComputedStyle(at).overflow === 'hidden') seen = Math.min(seen, at.getBoundingClientRect().width);
        return { src: i.src.split('/').pop(), larger: Math.round((i.getBoundingClientRect().width / seen) * 100) / 100, drawn: i.complete && i.naturalWidth > 0 };
      }));
      const until = async (ok, what) => {
        for (let i = 0; i < 60 && !(await ok()); i++) await pause(w, 100);
        expect(await ok(), `${what}: ${JSON.stringify(await covers())}`);
      };

      await w.go(`/trip/edit/${id}`);
      await until(async () => (await covers()).length === 1 && (await covers())[0].drawn, 'the picture the journey shows is here');
      same(await w.page.getByText(/Default photo/).count(), 0, 'and not the drawing');
      const first = (await covers())[0].src;
      await pause(w, 300);
      await w.picture('edit');

      await w.button('Crop the cover photo', 400);
      const crop = w.page.getByRole('dialog').or(w.page.locator('[aria-modal=true]')).first();
      await crop.getByText('Crop', { exact: true }).waitFor();
      await w.button('Larger');
      await w.button('Larger');
      // Dragged to its left edge: a cropped photo also moves sideways.
      const stage = await w.page.getByLabel('The photo and its frame').boundingBox();
      const middle = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
      await w.page.mouse.move(middle.x, middle.y);
      await w.page.mouse.down();
      await w.page.mouse.move(middle.x + 80, middle.y, { steps: 4 });
      await w.page.mouse.move(middle.x + 400, middle.y, { steps: 4 });
      await w.page.mouse.up();
      await pause(w, 200);
      await w.picture('crop');
      // Two fingers. Only Chromium lets a test do that.
      if (engine === 'chromium') {
        const tools = await w.context.newCDPSession(w.page);
        const two = (type, apart) => tools.send('Input.dispatchTouchEvent', { type, touchPoints: apart ? [{ x: middle.x - apart, y: middle.y }, { x: middle.x + apart, y: middle.y }] : [] });
        const larger = () => w.page.getByRole('slider', { name: 'Size of the photo' }).getAttribute('aria-valuenow').then(Number);
        same(await larger(), 150, 'two taps on +');
        await two('touchStart', 40);
        for (const apart of [50, 60, 70, 80]) await two('touchMove', apart);
        await two('touchEnd');
        expect(Math.abs((await larger()) - 300) < 6, `twice as far apart is twice as large: ${await larger()}`);
        for (let i = 0; i < 6; i++) await w.button('Smaller');
        same(await larger(), 150, 'and back');
      }
      await w.button('Done', 300);
      await until(async () => (await covers())[0]?.larger === 1.5, 'the form shows it cropped');
      await w.button('Save changes');
      await w.sees('Your journey').catch(() => undefined);
      await until(async () => /\/trip\/[0-9a-f-]+\/?$/.test(new URL(w.page.url()).pathname) || !/edit/.test(w.page.url()), 'saved');
      await w.go(`/trip/${id}`);
      await until(async () => (await covers())[0]?.larger === 1.5 && (await covers())[0].src === first, 'the journey’s page shows it cropped');
      await w.picture('cropped');

      // Another cover, chosen while something else was typed.
      await w.go(`/trip/edit/${id}`);
      await until(async () => (await covers())[0]?.larger === 1.5, 'still cropped');
      await w.page.getByLabel('Journey title').fill('Manali, again');
      await w.button('Change the cover photo', 500);
      await w.text('From this journey’s photos');
      await w.text('Collage');
      await w.button('Save cover');
      await w.sees('Cover saved');
      await until(async () => (await covers()).length === 3, 'back in the form: the collage');
      same(await w.page.getByLabel('Journey title').filter({ visible: true }).inputValue(), 'Manali, again', 'with what was typed');
      await w.button('Crop the cover photo', 400);
      await w.press(w.page.getByRole('tab', { name: 'Photo 2 of the collage' }));
      await w.button('Larger');
      await pause(w, 200);
      await w.picture('crop-collage');
      await w.button('Done', 300);
      await w.button('Save changes', 800);
      await w.go(`/trip/${id}`);
      await until(async () => (await covers()).length >= 3 && (await covers())[1].larger === 1.25, 'one photo of the collage is cropped');
      await w.sees('Manali, again');
    },
  },

  'photos-upright': {
    what: 'photos taken with the phone held upright are kept upright, made smaller beside the page or, where that fails, on it',
    run: async ({ device, engine, file, bytes }) => {
      // Lying on its side in the file, with the word "turn me" in front, as a phone writes it.
      const lying = bytes(file('photo.jpg'));
      const exif = Buffer.from('4578696600004d4d002a00000008000101120003000000010006000000000000', 'hex');
      const upright = Buffer.concat([lying.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif, lying.subarray(2)]);
      const photos = [1, 2, 3].map(n => ({ name: `IMG_${n}.jpg`, mimeType: 'image/jpeg', buffer: upright }));
      for (const blocked of [false, true]) {
        const w = await device({ cloud: makeCloud(makePerson()) });
        let beside = 0;
        w.page.on('worker', worker => (beside += /photo-worker/.test(worker.url()) ? 1 : 0));
        if (blocked) await w.page.addInitScript(() => {
          const Real = window.Worker;
          window.Worker = class extends Real { constructor(url, options) { super(/photo-worker/.test(String(url)) ? '/no-such-file.js' : url, options); } };
        });
        await newJourney(w);
        await addToMoment(w, photos);
        await w.page.getByRole('button', { name: 'Remove photo 3' }).waitFor({ timeout: 20_000 });
        await w.button('Save moment');
        await w.sees('1 moment');
        // Beside the picture as this browser shows it itself.
        const seen = await w.page.evaluate(async original => {
          const look = async address => {
            const image = new Image();
            image.src = address;
            await image.decode();
            const canvas = Object.assign(document.createElement('canvas'), { width: 24, height: 36 });
            const draw = canvas.getContext('2d');
            draw.drawImage(image, 0, 0, 24, 36);
            return { size: [image.naturalWidth, image.naturalHeight], points: [...draw.getImageData(0, 0, 24, 36).data] };
          };
          const cache = await caches.open('wayfare-files');
          const kept = (await cache.keys()).filter(r => /ready-/.test(r.url));
          const own = await look(original);
          return Promise.all(kept.map(async r => {
            const blob = await (await cache.match(r)).blob();
            const it = await look(URL.createObjectURL(blob));
            return { size: it.size, off: it.points.reduce((sum, p, i) => sum + Math.abs(p - own.points[i]), 0) / it.points.length, exif: new TextDecoder('latin1').decode(await blob.slice(0, 4000).arrayBuffer()).includes('Exif') };
          }));
        }, `data:image/jpeg;base64,${upright.toString('base64')}`);
        same(seen.map(s => s.size), [[1067, 1600], [1067, 1600], [1067, 1600]], `kept upright${blocked ? ', on the page' : ''}`);
        expect(seen.every(s => s.off < 6), `and the right way round: ${seen.map(s => s.off.toFixed(1))}`);
        same(seen.some(s => s.exif), false, 'without what the phone wrote in it');
        if (engine === 'chromium' && !blocked) expect(beside > 0, 'made smaller beside the page');
      }
    },
  },

  'photos-broken': {
    what: 'a photo that is damaged says so, the others are saved, and nothing hangs',
    run: async ({ device, file, bytes }) => {
      const jpeg = bytes(file('photo.jpg'));
      const w = await device({ cloud: makeCloud(makePerson()) });
      await newJourney(w);
      const good = photoTakenAt(jpeg, '10:30');
      const bad = { ...photoTakenAt(jpeg, '11:30'), buffer: photoTakenAt(jpeg, '11:30').buffer.subarray(0, 120) };
      await addToMoment(w, [good, bad]);
      await w.sees('2 photos, sorted by time', 20_000);
      await w.button('Save 2 moments');
      await w.sees(/1 moment saved, 1 not yet\. This photo could not be opened here\. Tap it to leave it out/, 20_000);
      await w.press(w.page.getByRole('button', { name: /^Photo \d+, 11:30/ }));
      await w.picture();
      // The other is in the journal; this page still holds the damaged one, until it is left out as it says.
      await w.press(w.page.getByText('Leave it out', { exact: true }));
      await w.sees('1 moment');
      same(await w.page.getByRole('button', { name: /^Remove photo/ }).count(), 0, 'nothing stays behind in the moment box');
    },
  },

  'sorting-computer': {
    what: 'photos sorted into moments with a mouse; just one moment saved; Cancel leads back to the moment box',
    run: async ({ device, file, bytes }) => {
      const jpeg = bytes(file('photo.jpg'));
      const w = await device({ computer: true });
      await newJourney(w);
      const day = ['10:30', '11:30', '12:00'].map(clock => photoTakenAt(jpeg, clock));
      const photo = clock => w.page.getByRole('button', { name: new RegExp(`^Photo \\d+, ${clock}`) }).filter({ visible: true });
      const middle = async l => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
      await words(w).fill('A day out.');
      await addToMoment(w, day);
      await w.sees('3 photos, sorted by time', 20_000);
      await w.button('Cancel');
      await w.sees('Your first moment');
      same(await words(w).inputValue(), 'A day out.', 'the box is as it was');
      await addToMoment(w, day);
      await w.sees('3 photos, sorted by time', 20_000);
      await pause(w, 500);
      const drag = async (from, to, end) => {
        await w.page.mouse.move(...from);
        await w.page.mouse.down();
        await w.page.mouse.move(from[0] + 12, from[1] + 12, { steps: 3 });
        await w.page.mouse.move(...to, { steps: 10 });
        await pause(w, 150);
        await end();
        await w.page.mouse.up();
        await pause(w, 300);
      };
      const target = await middle(photo('11:30'));
      await drag(await middle(photo('12:00')), target, () => w.page.keyboard.press('Escape'));
      await w.sees('3 moments');
      await drag(await middle(photo('12:00')), target, () => w.picture('dragging'));
      await w.sees('Moved to 11:30 am');
      await w.sees('Save 2 moments');
      await w.press(w.page.getByRole('tab', { name: 'Just 1 moment' }));
      await w.button('Save 1 moment');
      await w.sees('1 moment added', 30_000);
      await w.sees('A day out.');
      same(await words(w).inputValue(), '', 'the moment box is empty');
    },
  },

  safety: {
    what: 'Safety: the SOS text, calls, a live link whose share window never answers, and stopping it, also without an answer from the server',
    run: async ({ device, engine }) => {
      const w = await device();
      await w.page.addInitScript(() => {
        // An iPhone's share window that is put away without a word. Like there, no second one opens then.
        window.sheets = [];
        window.answers = 'never';
        window.leftFor = [];
        const define = (key, value) => Object.defineProperty(Navigator.prototype, key, { configurable: true, value });
        let waiting = false;
        define('canShare', () => true);
        define('share', what => {
          if (waiting) return Promise.reject(new DOMException('share() is already in progress', 'InvalidStateError'));
          window.sheets.push(what.text);
          if (window.answers === 'away') return Promise.reject(new DOMException('Abort due to cancellation of share.', 'AbortError'));
          waiting = true;
          return new Promise(() => undefined);
        });
        define('clipboard', { writeText: async text => void (window.copied = text) });
        // The address of a text message or a call: the made-up phone has no app for it.
        window.navigation?.addEventListener('navigate', event => {
          if (/^(sms|tel):/.test(event.destination.url)) window.leftFor.push(event.destination.url);
        });
      });
      const links = () => w.cloud.rows('live_shares');
      const over = link => link.expires_at === 'now';
      const live = w.visible(w.page.getByRole('button', { name: /^\W*Share live for 4 h$/ }));
      const stop = w.visible(w.page.getByRole('button', { name: /^\W*Stop sharing$/ }));

      await w.go('/safety/');
      await w.sees('Emergency contacts');
      await w.button(/SOS\. Text your emergency contacts/);
      await w.dialog.getByText('Send SOS?').waitFor({ timeout: 5000 });
      await w.press(w.dialog.getByRole('button', { name: 'Send SOS text' }));
      await w.dialog.getByText('Add an emergency contact').waitFor({ timeout: 5000 });
      await w.press(w.dialog.getByRole('button', { name: 'OK' }));
      // Some engines end a tap a little later, and that takes the cursor out of a box that is typed in at once. Nobody is that quick.
      await pause(w, 400);
      for (const [name, phone] of [['Amma', '+91 99999 00000'], ['Achan', '+91 99999 00001']]) {
        await w.page.getByLabel('Name', { exact: true }).fill(name);
        await w.page.getByLabel('Phone', { exact: true }).fill(phone);
        const at = await w.page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName);
        same([await w.page.getByLabel('Name', { exact: true }).inputValue(), await w.page.getByLabel('Phone', { exact: true }).inputValue()], [name, phone], `name and number are in their boxes (the cursor is on ${at})`);
        // A browser scrolls the box that is typed in into view by itself. That closed the keyboard once.
        await w.page.evaluate(() => { for (let e = document.activeElement; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 60 && /auto|scroll/.test(getComputedStyle(e).overflowY)) { e.scrollTop += e.scrollTop > 40 ? -30 : 30; break; } });
        await pause(w, 250);
        same(await w.page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName), 'Phone', 'the cursor stays in the box when the page scrolls');
        // A finger that drags the page does close it: the keyboard covers half of a phone. Only Chromium lets a test move a finger.
        if (engine === 'chromium' && name === 'Amma') {
          const phoneScreen = await w.context.newCDPSession(w.page);
          const touch = (type, y) => phoneScreen.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 12, y }] });
          await touch('touchStart', 300);
          for (const y of [320, 345, 370, 395]) await touch('touchMove', y);
          await touch('touchEnd', 0);
          await pause(w, 500);
          same(await w.page.evaluate(() => document.activeElement?.tagName), 'BODY', 'dragging the page closes the keyboard');
        }
        await w.button(/Add contact/);
        await w.sees(name);
        await pause(w, 400);
      }

      // Started: the share window never says that it is gone, and "Stop sharing" works all the same.
      await live.click();
      await stop.waitFor({ timeout: 15_000 });
      await w.page.waitForFunction(() => window.sheets.length === 1, null, { timeout: 5000 });
      expect(/Follow my live location on Wayfare for the next 4 hours:\nhttps:\S+\/live\/\?id=\S+$/.test(await w.page.evaluate(() => window.sheets[0])), 'the link is what is sent');
      await pause(w, 400);
      expect(await stop.isEnabled(), '"Stop sharing" can be pressed while the share window hasn’t answered');
      await w.picture('live');
      // The link once more: this iPhone opens no second window, so the words can be copied.
      await w.button(/^\W*Link$/);
      await w.dialog.getByText('Copy and send it').waitFor({ timeout: 5000 });
      await w.press(w.dialog.getByRole('button', { name: 'Copy' }));
      await w.press(w.dialog.getByRole('button', { name: 'OK' }));
      same((await w.page.evaluate(() => window.copied)).split('id=')[1], links()[0].id, 'the copied link');
      await stop.click();
      await w.sees('Live location stopped');
      await live.waitFor({ timeout: 5000 });
      expect(over(links()[0]), 'the server knows that it is over');

      // Put away the usual way: no message about an error.
      await w.go('/safety/');
      await w.page.evaluate(() => void (window.answers = 'away'));
      await live.click();
      await stop.waitFor({ timeout: 15_000 });
      await pause(w, 600);
      const words = await w.page.evaluate(() => document.body.innerText);
      expect(!/cancellation|couldn’t be sent|Could not update/i.test(words), `closing the window is no error: ${words.slice(0, 300)}`);
      // The SOS text has the place and the live link.
      if (engine === 'chromium') {
        await w.button(/SOS\. Text your emergency contacts/);
        await w.press(w.dialog.getByRole('button', { name: 'Send SOS text' }));
        await w.page.waitForFunction(() => window.leftFor.length > 0, null, { timeout: 12_000 });
        const text = decodeURIComponent(await w.page.evaluate(() => window.leftFor[0]));
        for (const part of [/^sms:\+919999900000,\+919999900001\?body=SOS from /, /Map: https:\/\/maps\.google\.com\/\?q=\d/, new RegExp(`id=${links()[1].id}`)]) expect(part.test(text), `the SOS text has ${part}: ${text}`);
        await w.button(/^Call 112/);
        await w.page.waitForFunction(() => window.leftFor.includes('tel:112'), null, { timeout: 5000 });
        await w.button('Call Achan');
        await w.page.waitForFunction(() => window.leftFor.includes('tel:+919999900001'), null, { timeout: 5000 });
      }
      // No signal: it stops here at once, says what is still to come, and the server hears of it later.
      w.cloud.offline = true;
      await stop.click();
      await w.sees(/Live location stopped on this phone/, 9000);
      await live.waitFor({ timeout: 5000 });
      expect(!over(links()[1]), 'not known to the server yet');
      w.cloud.offline = false;
      for (let i = 0; i < 40 && !over(links()[1]); i++) await pause(w, 500);
      expect(over(links()[1]), 'the server hears of it once it is there again');

      // Nowhere to be found: a second tap writes the SOS text without waiting.
      await w.page.evaluate(() => {
        window.leftFor.length = 0;
        navigator.geolocation.getCurrentPosition = () => undefined;
      });
      await w.button(/SOS\. Text your emergency contacts/);
      await w.press(w.dialog.getByRole('button', { name: 'Send SOS text' }));
      await w.sees(/Finding where you are/);
      await w.picture('finding');
      await w.button(/Finding where you are/);
      await w.sees(/Texts 2 contacts your GPS location/, 3000);
      if (engine === 'chromium') expect(/body=SOS from /.test(decodeURIComponent(await w.page.evaluate(() => window.leftFor[0] ?? ''))), 'the text is written');
      await w.button('Remove Amma');
      await w.press(w.dialog.getByRole('button', { name: 'Remove' }));
      await w.gone('Amma');
    },
  },

  sharing: {
    what: 'the recap picture, the journey and the year as pictures with solid corners, and a trip added to the calendar',
    run: async ({ device, file, read, bytes }) => {
      const w = await device();
      const id = await newJourney(w);
      await words(w).fill('For the picture.');
      await addToMoment(w, [file('photo.jpg')]);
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
      // The two wrapped cards are rounded on the screen only: a see-through corner turns black or white in other apps.
      for (const [screen, button] of [[`/trip/wrapped/${id}`, 'Share my journey'], ['/wrapped', 'Share my year']]) {
        await w.go(screen);
        await w.sees(button);
        await pause(w, 1000);
        const [card] = await Promise.all([w.page.waitForEvent('download', { timeout: 20_000 }), w.button(new RegExp(`${button}$`))]);
        const corners = await w.page.evaluate(async data => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
          const draw = canvas.getContext('2d');
          draw.drawImage(image, 0, 0);
          const [right, bottom] = [canvas.width - 2, canvas.height - 2];
          return [[1, 1], [right, 1], [1, bottom], [right, bottom]].map(([x, y]) => [...draw.getImageData(x, y, 1, 1).data]);
        }, bytes(await card.path()).toString('base64'));
        await card.saveAs(new URL(`../../web-smoke/${button === 'Share my year' ? 'year' : 'journey'}-${card.suggestedFilename()}`, import.meta.url).pathname);
        expect(corners.every(([red, green, blue, solid]) => solid === 255 && green < 60 && blue > red), `${button}: purple to the corners: ${JSON.stringify(corners)}`);
      }
    },
  },

  year: {
    what: 'the year in travel of someone who never recorded a route: kilometres from place to place, days away, and nothing that reads as zero; the You page says the same',
    run: async ({ device }) => {
      const person = makePerson();
      person.profile.home_region = 'Kochi';
      person.profile.home_country = 'India';
      const cloud = makeCloud(person);
      // Last year, where the phone is, so that it has happened whenever this runs.
      const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(new Date())) - 1;
      const row = { user_id: person.id, created_at: `${year}-01-01T06:00:00Z`, updated_at: `${year}-12-31T06:00:00Z` };
      const id = n => `6d0a7c1e-0000-4000-8000-0000000005${n}`;
      const journeys = [['Dubai', '02-01', '02-04', 'AE'], ['Toronto', '06-01', '06-03', 'CA'], ['Munnar', '09-10', '09-12', 'IN']];
      journeys.forEach(([place, from, to, country], i) => {
        cloud.rows('trips').push({ ...row, id: id(10 + i), title: `${place} at last`, trip_type: 'city', destination: place, place_key: place.toLowerCase(), starts_on: `${year}-${from}`, ends_on: `${year}-${to}`, status: 'completed', visibility: 'private', share_id: null, currency: 'INR' });
        for (const n of [0, 1]) cloud.rows('entries').push({ ...row, id: id(20 + i * 2 + n), trip_id: id(10 + i), recorded_at: `${year}-${from}T0${6 + n}:00:00Z`, body: 'A day out.', mood: null, place_name: place, country_code: country });
      });
      const w = await device({ cloud });
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);
      await w.go(`/wrapped/?year=${year}`);
      await w.sees('Share my year');
      const card = await w.page.evaluate(() => document.body.innerText);
      for (const words of [/\n3\njourneys/, /\n2\d,\d{3} km\ntravelled/, /\n10\ndays away/, /\n6\nmoments written/, /3 countries/, /LONGEST HOP\n1\d,\d{3} km\n.+ → /, /AROUND THE EARTH\n\d+% of the way/]) expect(words.test(card), `the card says ${words}: ${card}`);
      expect(!/\n0 |\n—|recorded routes|highest point/.test(card), `nothing on it is nothing: ${card}`);
      await w.go('/profile/');
      await w.sees(/^2\d,\d{3} km$/);
      await w.sees('Travelled');
    },
  },

  clip: {
    what: 'a video clip, played and still there after opening again',
    run: async ({ device, file, engine }) => {
      const w = await device();
      const id = await newJourney(w);
      await addToMoment(w, [file('clip.webm')]);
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

  photos: {
    what: 'an iPhone and a computer ask by themselves where a photo comes from: Wayfare does not ask as well',
    run: async ({ device, engine, file }) => {
      const iPhone = engine === 'webkit' ? {} : { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
      for (const kind of [{ options: iPhone }, { computer: true }]) {
        const w = await device(kind);
        const id = await newJourney(w);
        const busy = () => w.page.getByLabel('Adding photos').filter({ visible: true }).count();
        const [first] = await Promise.all([w.page.waitForEvent('filechooser', { timeout: 8000 }), w.text('Photo')]);
        expect(first.isMultiple(), 'several photos at once');
        same(await w.dialog.count(), 0, 'nothing of ours over the menu');
        same(await busy(), 0, 'nothing is on its way while the menu is open');
        // Closed without a photo: the button works again.
        await w.page.evaluate(() => document.querySelector('input[type=file]').dispatchEvent(new Event('cancel')));
        await addToMoment(w, [file('photo.jpg')]);
        await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 15_000 });
        await words(w).fill('One question is enough.');
        await w.button('Save moment');
        await w.sees('1 moment');
        // A clip: what the question said about clips is said once there is one.
        await addToMoment(w, [file('clip.webm')]);
        await w.sees(/Video clips stay on this (phone|computer) \(they are not backed up\)\./);
        await w.page.getByRole('button', { name: 'Remove video clip 1' }).waitFor({ timeout: 20_000 });
        await w.picture(kind.computer ? 'computer' : 'iphone');
        await w.button('Save moment');
        await w.sees('2 moments');
        // The profile photo, with none to remove yet.
        await w.go('/profile/edit/');
        await choose(w, () => w.press(w.page.getByRole('button', { name: 'Change profile photo' })), [file('photo.jpg')]);
        // Copying the photo takes a moment: until it shows there is none to remove, and the button opens the menu again.
        await w.page.getByRole('button', { name: 'Change profile photo' }).locator('img').first().waitFor({ timeout: 15_000 });
        await w.press(w.page.getByRole('button', { name: 'Change profile photo' }), 600);
        await w.sees('Remove photo');
        same(await w.page.getByText('Take a photo').count(), 0, 'no camera of ours next to the phone’s own');
        void id;
      }
    },
  },

  leaving: {
    what: 'signing out with a video clip that is only here: it can be saved first',
    run: async ({ device, file }) => {
      const w = await device({ cloud: makeCloud(makePerson()) });
      await newJourney(w);
      await addToMoment(w, [file('clip.webm')]);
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

  swipe: {
    what: 'photos of a moment, full screen: swiped one by one with a finger, zoomed, and a clip that plays when it is reached',
    run: async ({ device, engine, file }) => {
      const w = await device();
      await newJourney(w);
      await addToMoment(w, [file('photo.jpg'), file('photo.jpg'), file('clip.webm')]);
      await w.page.getByRole('button', { name: 'Remove video clip 3' }).waitFor({ timeout: 20_000 });
      await words(w).fill('Three to look at.');
      await w.button('Save moment');
      await w.sees('1 moment');
      await pause(w, 500);
      const open = async n => {
        await w.press(w.page.getByRole('button', { name: new RegExp(`^(Photo|Video clip) ${n} of 3`) }).or(w.page.getByLabel(new RegExp(`^(Photo|Video clip) ${n} of 3`))).filter({ visible: true }).first(), 600);
        await w.sees(`${n} / 3`).catch(async e => expect(false, `${e.message}; at ${await list()}, the focus is on ${await w.page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName)}`));
      };
      const list = () => w.page.evaluate(() => {
        const wide = [...document.querySelectorAll('[role=dialog] *, [aria-modal] *')].filter(e => e.scrollWidth > innerWidth * 2 && /auto|scroll|hidden/.test(getComputedStyle(e).overflowX));
        return wide.length ? Math.round((wide[0].scrollLeft / wide[0].clientWidth) * 100) / 100 : null;
      });
      await open(1);
      same(await list(), 0, 'the first photo');
      // The focus moves once the window has faded in, which takes longer on a busy machine.
      await w.page.waitForFunction(() => !!document.activeElement?.closest('[role=dialog], [aria-modal]'), null, { timeout: 5000 }).catch(() => undefined);
      same(await w.page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Close photo', 'the focus is on what closes it, not on a clip further on');
      // Only Chromium lets a test move a finger; elsewhere at least the page lets the browser take a sideways one.
      if (engine === 'chromium') {
        await finger(w, 330, 70, 420);
        same(await list(), 1, 'a swipe to the left brings the second photo');
        await w.sees('2 / 3');
        // Zoomed in, the finger moves the photo itself; back at its size it turns the page again.
        const twice = async () => { await w.page.touchscreen.tap(206, 420); await pause(w, 90); await w.page.touchscreen.tap(206, 420); await pause(w, 700); };
        await twice();
        await finger(w, 330, 70, 420);
        same(await list(), 1, 'a zoomed photo stays');
        await w.sees('2 / 3');
        await twice();
        // A quick flick is one photo, not two.
        await finger(w, 330, 70, 420, 3);
        same(await list(), 2, 'and on to the clip');
        await w.sees('3 / 3');
        await w.page.waitForFunction(() => [...document.querySelectorAll('video')].some(v => v.currentTime > 0), null, { timeout: 8000 });
        await finger(w, 70, 330, 420);
        await w.sees('2 / 3');
        await w.picture('second');
      }
      await w.press(w.page.getByRole('button', { name: 'Close photo' }), 500);
      await open(2);
      same(await list(), 1, 'opened at the photo that was tapped');
      if (engine !== 'chromium') return;

      // A mouse has no finger: arrows on the page and on the keyboard.
      const c = await device({ computer: true });
      await newJourney(c);
      await addToMoment(c, [file('photo.jpg'), file('photo.jpg')]);
      await c.page.getByRole('button', { name: 'Remove photo 2' }).waitFor({ timeout: 20_000 });
      await words(c).fill('Two to look at.');
      await c.button('Save moment');
      await c.sees('1 moment');
      await c.press(c.page.getByLabel(/^Photo 1 of 2/).filter({ visible: true }).first(), 600);
      same(await c.page.getByLabel('Previous photo').count(), 0, 'nothing before the first');
      await c.press(c.page.getByRole('button', { name: 'Next photo' }), 900);
      await c.sees('2 / 2');
      await c.picture('computer');
      // Whole, inside Wayfare's column: not laid out for the window and cut off.
      const column = await c.page.evaluate(() => { const b = document.body.getBoundingClientRect(); return [b.left, b.right]; });
      const photo = await c.page.evaluate(() => { const b = [...document.querySelectorAll('[role=dialog] img, [aria-modal] img')].at(-1).getBoundingClientRect(); return [b.left, b.right]; });
      expect(photo[0] >= column[0] - 1 && photo[1] <= column[1] + 1, `the photo is inside the column: ${photo} in ${column}`);
      same(await c.page.getByLabel('Next photo').count(), 0, 'nothing after the last');
      await c.page.keyboard.press('ArrowLeft');
      await c.sees('1 / 2');
      await c.page.keyboard.press('ArrowRight');
      await c.sees('2 / 2');
    },
  },

  'partners-guest': {
    what: 'Trip Partners without an account: it is in the menu, and says that it needs signing in',
    run: async ({ device }) => {
      const w = await device({ signedIn: false });
      // It is no longer offered; who chose it earlier keeps it (src/lib/session.ts).
      await w.page.addInitScript(() => localStorage.setItem('wayfare_guest_mode_v1', '1'));
      await newJourney(w);
      await saveMoment(w, 'On my own for now.');
      await w.button('Journey options', 400);
      await w.text('Trip Partners');
      await w.dialog.getByText(/Sign in with Google to back it up/).waitFor({ timeout: 5000 });
      await w.picture('');
      await w.press(w.dialog.getByRole('button', { name: 'Not now' }));
      await w.sees('On my own for now.');
      await w.button('Journey options', 400);
      await w.text('Trip Partners');
      await w.press(w.dialog.getByRole('button', { name: 'Sign in' }));
      await w.sees('Continue with Google');
    },
  },

  days: {
    what: 'a journey of six days: the grid and order buttons and the days in one line, from the left; the newest first on the road, the first day once it is over, and a chosen order stays',
    run: async ({ device, engine }) => {
      const person = makePerson();
      const cloud = makeCloud(person);
      const day = n => new Date(Date.now() - (5 - n) * 86_400_000);
      // The day it is on this test's phone (India), where the date changes five and a half hours before it does here.
      const date = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
      const id = '6d0a7c1e-0000-4000-8000-000000000001';
      const row = { user_id: person.id, created_at: day(0).toISOString(), updated_at: day(0).toISOString() };
      cloud.rows('trips').push({ ...row, id, title: 'Six days in Spiti', trip_type: 'trek', destination: 'Spiti', starts_on: date(day(0)), ends_on: null, status: 'active', visibility: 'private', share_id: null, currency: 'INR', open_to_meet: false });
      const over = '6d0a7c1e-0000-4000-8000-000000000002';
      cloud.rows('trips').push({ ...row, id: over, title: 'Two days in Hampi', trip_type: 'trek', destination: 'Hampi', starts_on: date(day(-20)), ends_on: date(day(-19)), status: 'active', visibility: 'private', share_id: null, currency: 'INR', open_to_meet: false });
      for (const [n, body] of ['The first evening', 'The last morning'].entries()) cloud.rows('entries').push({ ...row, id: `6d0a7c1e-0000-4000-8000-00000000002${n}`, trip_id: over, recorded_at: day(n - 20).toISOString(), body, mood: null, place_name: null });
      for (let n = 0; n < 6; n++) cloud.rows('entries').push({ ...row, id: `6d0a7c1e-0000-4000-8000-00000000001${n}`, trip_id: id, recorded_at: day(n).toISOString(), body: `Words of day ${n + 1}`, mood: null, place_name: null });
      const w = await device({ cloud });
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);
      await w.go(`/trip/${id}`);
      await w.sees('Words of day 6');
      const button = name => w.page.getByRole('button', { name }).filter({ visible: true }).first();
      const row1 = [button('Show photos as a grid'), button(/^Order: /), button('All days'), button(/^Today/)];
      await row1[2].scrollIntoViewIfNeeded();
      await w.picture('row');
      const boxes = await Promise.all(row1.map(b => b.boundingBox()));
      expect(boxes.every((b, i) => !i || b.x >= boxes[i - 1].x + boxes[i - 1].width), `one after the other, from the left: ${JSON.stringify(boxes)}`);
      const middles = boxes.map(b => b.y + b.height / 2);
      expect(Math.max(...middles) - Math.min(...middles) <= 1.5, `their middles are in one line: ${middles}`);
      expect(boxes[0].width >= 36 && boxes[1].width >= 36, `the two icons are big enough for a finger: ${boxes.map(b => b.width)}`);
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
      if (engine === 'chromium') {
        // A finger over the moments turns the days: the next one, and back.
        const over = async text => {
          const words = w.page.getByText(text).filter({ visible: true }).first();
          await words.scrollIntoViewIfNeeded();
          const b = await words.boundingBox();
          return b.y + b.height / 2;
        };
        await w.press(button('Day 2'));
        await finger(w, 340, 90, await over('Words of day 2'));
        await w.gone('Words of day 2').catch(() => expect(false, 'a swipe to the left leaves day 2'));
        await w.sees('Words of day 3');
        await finger(w, 90, 340, await over('Words of day 3'));
        await w.sees('Words of day 2');
        await w.press(button('All days'));
      }
      await w.press(button('Show photos as a grid'));
      await button('Show moments as a list').waitFor({ timeout: 5000 });
      // The order stays the way someone turned it in this journey; another one that goes on opens with the newest.
      await w.go(`/trip/${id}`);
      await w.sees('Words of day 1');
      await button('Order: oldest first').waitFor({ timeout: 5000 });
      await newJourney(w, 'The next one');
      await saveMoment(w, 'Somewhere else.');
      await button('Order: newest first').waitFor({ timeout: 5000 });
      // One that is over opens with its first day, until someone turns it: that stays too.
      await w.go(`/trip/${over}`);
      await w.sees('The first evening');
      await button('Order: oldest first').waitFor({ timeout: 5000 });
      const above = async (one, other) => {
        for (let i = 0; i < 25; i++) {
          const [a, b] = await Promise.all([one, other].map(t => w.page.getByText(t).filter({ visible: true }).first().boundingBox()));
          if (a && b && a.y < b.y) return true;
          await pause(w, 200);
        }
        return false;
      };
      expect(await above('The first evening', 'The last morning'), 'a journey that is over starts with its first day');
      await w.press(button('Order: oldest first'));
      await pick(w, /Newest first/);
      expect(await above('The last morning', 'The first evening'), 'turned around: the last day on top');
      await w.go(`/trip/${over}`);
      await w.sees('The last morning');
      await button('Order: newest first').waitFor({ timeout: 5000 });
      await w.go(`/trip/${id}`);
      await button('Order: oldest first').waitFor({ timeout: 5000 });
    },
  },

  dates: {
    what: 'a journey without dates is a plan; its first photos set the dates, more move them, Undo puts them back, and with the last moment deleted it is a plan again',
    run: async ({ device, file, bytes }) => {
      const jpeg = bytes(file('photo.jpg'));
      const shot = (clock, daysAgo) => photoTakenAt(jpeg, clock, daysAgo);
      const day = daysAgo => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric' }).format(new Date(Date.now() - daysAgo * 86_400_000)));
      const cloud = makeCloud(makePerson());
      const w = await device({ cloud });
      await w.go('/trip/new/');
      await w.sees(/they come from your photos and moments/);
      await w.page.getByPlaceholder('Name your journey').fill('No dates at all');
      await w.picture('form');
      await w.text('Create journey');
      await w.sees('Your first moment');
      const id = w.page.url().split('/trip/')[1].replace(/\/$/, '');
      await w.sees('Planning');
      // The first and the last day, as its edit page shows what was saved: "24–27 Dec 2026", "30 Dec 2026 – 2 Jan 2027".
      const dates = async () => {
        await w.go(`/trip/edit/${id}`);
        const field = w.page.getByRole('button', { name: /Opens a calendar/ }).filter({ visible: true }).first();
        await field.waitFor({ timeout: 15_000 });
        return ((await field.getAttribute('aria-label')).replace(/\b20\d\d\b/g, '').match(/\d+/g) ?? []).map(Number);
      };
      const add = async (files, text) => {
        await w.go(`/trip/${id}`);
        await w.press(words(w), 0);
        await words(w).fill(text);
        await addToMoment(w, files);
        await w.page.getByRole('button', { name: `Remove photo ${files.length}` }).waitFor({ timeout: 15_000 });
        await w.button('Save moment');
      };
      await add([shot('10:30', 9)], 'The first day.');
      await w.sees(/Dates set: /, 20_000);
      // Its days are over now. That is said when it is opened again, not above the box while something is being added to it.
      await pause(w, 600);
      same(await w.page.getByText('This journey is over').filter({ visible: true }).count(), 0, 'nothing pushes the page down while photos are being added');
      await w.picture('set');
      await w.go(`/trip/${id}`);
      await w.sees(/This journey is over/);
      same(await dates(), [day(9)], 'the day of the photo');
      // Photos of two later days, sorted into two moments: the end moves along.
      await w.go(`/trip/${id}`);
      await addToMoment(w, [shot('10:30', 7), shot('15:30', 6)]);
      await w.page.getByRole('button', { name: 'Save 2 moments' }).filter({ visible: true }).waitFor({ timeout: 20_000 });
      await w.button('Save 2 moments');
      await w.sees(/2 moments added\. Dates now /, 30_000);
      await w.picture('moved');
      same(await dates(), [day(9), day(6)], 'from the first day to the last');
      // Undo: the dates as they were, and left alone from now on.
      await add([shot('09:00', 4)], 'One more day.');
      await w.sees(/Dates now /, 20_000);
      await w.button('Undo');
      await pause(w, 600);
      same(await dates(), [day(9), day(6)], 'back');
      await add([shot('09:00', 3)], 'And another.');
      await w.sees('And another.');
      await pause(w, 600);
      same(await dates(), [day(9), day(6)], 'left alone');

      // A moment of now in a journey without dates: it is on the road. Deleted again: a plan.
      await w.go('/trip/new/');
      await w.page.getByPlaceholder('Name your journey').fill('Just left');
      await w.text('Create journey');
      await w.sees('Your first moment');
      await saveMoment(w, 'Off we go.');
      await w.sees(new RegExp(`Dates set: from ${day(0)} `));
      await w.sees('On the road');
      await w.picture('on-the-road');
      await w.press(w.page.getByRole('button', { name: 'Moment options' }).filter({ visible: true }).first());
      await w.text('Delete moment');
      await w.press(w.dialog.getByRole('button', { name: 'Delete', exact: true }));
      await w.gone('Off we go.');
      await w.sees('Planning');
    },
  },

  'trip-page': {
    what: 'the top of a journey: the arrow close above a cover that is not tall, words clear of the round button, one arrow and one name in sight all the way down, the newest day first, and how many moments each day has',
    run: async ({ device, file, bytes }) => {
      const person = makePerson();
      const cloud = makeCloud(person);
      const friend = makePerson('Maya Friend', 'maya');
      cloud.rows('profiles').push(friend.profile);
      const day = n => new Date(Date.now() - (7 - n) * 86_400_000);
      const date = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
      const id = '6d0a7c1e-0000-4000-8000-000000000201';
      const row = { user_id: person.id, created_at: day(0).toISOString(), updated_at: day(0).toISOString() };
      // Eight days so far, and tomorrow is the last one. Two moments a day; day 5 has none.
      cloud.rows('trips').push({ ...row, id, title: 'Jaipur with Maya and the whole big family', trip_type: 'road_trip', destination: 'Jaipur', starts_on: date(day(0)), ends_on: date(day(8)), status: 'active', visibility: 'private', share_id: null, currency: 'INR' });
      cloud.rows('trip_members').push({ trip_id: id, user_id: friend.id, role: 'partner' });
      let k = 0;
      for (let n = 0; n < 8; n++) if (n !== 4) for (const part of ['early', 'late']) cloud.rows('entries').push({ ...row, id: `6d0a7c1e-0000-4000-8000-0000000003${10 + k++}`, trip_id: id, recorded_at: new Date(day(n).getTime() - (part === 'early' ? 90 : 60) * 1000).toISOString(), body: `Day ${n + 1}, ${part}. The road goes on.`, mood: null, place_name: null });
      cloud.rows('entries').push({ ...row, id: '6d0a7c1e-0000-4000-8000-000000000399', trip_id: id, recorded_at: day(-2).toISOString(), body: 'Bags are packed.', mood: null, place_name: null });
      cloud.rows('expenses').push({ ...row, id: '6d0a7c1e-0000-4000-8000-000000000401', trip_id: id, amount: 7310, currency: 'INR', category: 'food', note: null, spent_on: date(day(1)), entry_id: null });
      const w = await device({ cloud });
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);
      await w.go('/');
      await w.text(/^Jaipur with Maya/);
      await w.sees('Day 8, late. The road goes on.');
      const button = name => w.page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).filter({ visible: true });
      const box = async (l, what) => (await l.first().boundingBox()) ?? expect(false, `${what} is not there`);
      // The arrow stands close above the cover, the cover is as low as it can be, and the name begins under its round button.
      const below = async (what, tallest) => {
        const [back, more, status, name, last] = await Promise.all([box(button('Back'), 'the arrow'), box(button('Journey options'), 'the menu button'), box(w.page.getByText('On the road', { exact: true }).filter({ visible: true }), 'where it stands'), box(w.page.getByText(/^Jaipur with Maya/).filter({ visible: true }), 'the name'), box(button('Add a budget'), 'the last line')]);
        const top = more.y - 14;
        expect(back.x < 60 && back.y + back.height <= top && top - back.y - back.height <= 8, `${what}: the arrow is close above the cover, not on it: ${JSON.stringify([back, top])}`);
        expect(name.y >= more.y + more.height && name.y > status.y && status.x + status.width < more.x, `${what}: the words stay clear of the round button: ${JSON.stringify([more, status, name])}`);
        // The name takes two lines here.
        const height = last.y + last.height + 16 - top;
        expect(height <= tallest, `${what}: the cover is not tall: ${height}`);
        return name;
      };
      await below('no photo', 250);
      // Without a budget: one line, no empty bar.
      await w.sees('Add a budget');
      await w.sees('₹7,310');
      // A photo becomes the cover.
      await words(w).fill('With a picture.');
      const now = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).format(new Date());
      await addToMoment(w, [photoTakenAt(bytes(file('photo.jpg')), now, 0)]);
      await w.page.getByRole('button', { name: 'Remove photo 1' }).waitFor({ timeout: 20_000 });
      await w.button('Save moment');
      await w.sees('With a picture.');
      await pause(w, 1200);
      // Not with a mouse wheel: a phone's Safari has none.
      await w.page.evaluate(() => { for (const d of document.querySelectorAll('div')) if (d.scrollTop > 0) d.scrollTop = 0; });
      await pause(w, 300);
      const name = await below('with a photo', 250);
      expect(name.height > 40, `the name takes two lines here: ${name.height}`);
      await w.picture('top');

      // The words start close to the edge of the box, level with the buttons, and nothing empty stands between.
      const [typing, mood] = [await box(words(w), 'the box'), await box(button('Add a mood'), 'the mood button')];
      expect(mood.y - typing.y - typing.height <= 12 && typing.height <= 48, `no empty room in the box: ${JSON.stringify([typing, mood])}`);

      // The row of days: today first, then back in time; tomorrow has nothing in it yet.
      const labels = await w.page.getByRole('tablist').filter({ visible: true }).last().getByRole('button').allInnerTexts();
      same(labels, ['All days', 'Today', 'Day 7', 'Day 6', 'Day 5', 'Day 4', 'Day 3', 'Day 2', 'Day 1', 'Pre-trip'], 'the days');
      await w.sees('3 moments');
      expect((await w.page.getByText('2 moments', { exact: true }).count()) >= 5, 'each day says how many moments it has');
      await w.press(button(/^Today/));
      await w.gone('Day 7, late. The road goes on.');
      await w.press(button('Day 7'));
      await w.sees('Day 7, late. The road goes on.');
      // The only moment before the trip is deleted: its day leaves the row, and all days are there again.
      await w.press(button('Pre-trip'));
      await w.gone('Day 7, late. The road goes on.');
      await w.sees('Bags are packed.');
      await w.press(button('Moment options'));
      await w.press(w.page.getByText(/^Delete/));
      await w.press(w.dialog.getByRole('button', { name: /Delete/ }));
      await w.sees('Day 7, late. The road goes on.');
      same(await button('Pre-trip').count(), 0, 'nothing is left before the trip');

      // Down the page: at every step exactly one arrow in sight, and the name comes into the bar once it has left the cover.
      await w.sees('Day 8, late. The road goes on.');
      await w.page.waitForFunction(() => {
        const page = [...document.querySelectorAll('div')].filter(d => d.scrollHeight > d.clientHeight + 400 && d.clientHeight > 300 && /auto|scroll/.test(getComputedStyle(d).overflowY) && d.getClientRects().length).at(-1);
        if (page) page.dataset.page = '1';
        return !!page;
      }, null, { timeout: 5000 });
      const inSight = async l => { let n = 0; for (const one of await l.all()) { const b = await one.boundingBox(); if (b && b.y > -b.height / 2 && b.y < 800) n++; } return n; };
      for (const y of [0, 20, 60, 110, 170, 260, 500, 900, 170, 0]) {
        await w.page.evaluate(top => { document.querySelector('[data-page]').scrollTop = top; }, y);
        await pause(w, 260);
        expect((await inSight(button('Back'))) === 1, `one arrow in sight at ${y}: ${await inSight(button('Back'))}`);
        // The name on the cover counts as long as some of it stands under the bar; what is behind the bar is not seen.
        const bar = (await box(button('Back'), 'the arrow')).y + 48;
        const inBar = await w.page.getByRole('heading', { name: /^Jaipur with Maya/ }).filter({ visible: true }).count();
        let onCover = 0;
        for (const one of await w.page.getByText(/^Jaipur with Maya/).filter({ visible: true }).all()) { const b = await one.boundingBox(); if (b && b.y + b.height > bar + 1) onCover++; }
        expect(inBar + onCover === 1, `the name is there once at ${y}: ${inBar} in the bar, ${onCover} on the cover`);
        if (y === 60 || y === 500) await w.picture(`down-${y}`);
      }
      // The moments pill leads to the moments: their box is not hidden behind the bar.
      await w.press(button(/^\d+ moments$/));
      await pause(w, 900);
      const [journal, arrow] = [await box(words(w), 'the box'), await box(button('Back'), 'the arrow')];
      expect(journal.y >= arrow.y + 48 && journal.y < arrow.y + 140, `the box stands right under the bar: ${JSON.stringify([journal, arrow])}`);
      // Further down the arrow leads back too.
      await w.page.evaluate(() => { document.querySelector('[data-page]').scrollTop = 700; });
      await pause(w, 300);
      await w.press(button('Back'));
      await w.page.waitForFunction(() => !/\/trip\//.test(location.pathname), null, { timeout: 8000 });
      // Opened by its address there is nothing behind it: the arrow leads to Journeys.
      await w.go(`/trip/${id}`);
      await w.sees('Day 8, late. The road goes on.');
      await w.press(button('Back'));
      await w.page.waitForFunction(() => !/\/trip\//.test(location.pathname), null, { timeout: 8000 });
      await w.sees('Jaipur with Maya and the whole big family');
    },
  },

  'auto-place': {
    what: 'a place that comes by itself: asked once, only on a moment of now, taken off with one tap, switched off for good',
    run: async ({ device }) => {
      const person = makePerson();
      const cloud = makeCloud(person);
      const date = back => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() - back * 86_400_000));
      const id = '6d0a7c1e-0000-4000-8000-000000000101';
      const made = new Date(Date.now() - 4 * 86_400_000).toISOString();
      const row = { user_id: person.id, created_at: made, updated_at: made };
      cloud.rows('trips').push({ ...row, id, title: 'Five days in Lahaul', trip_type: 'trek', destination: 'Lahaul', starts_on: date(4), ends_on: null, status: 'active', visibility: 'private', share_id: null, currency: 'INR' });
      const w = await device({ cloud });
      // The browser's side: what it says about location, and how often a position was read.
      await w.context.addInitScript(() => {
        const real = navigator.permissions.query.bind(navigator.permissions);
        window.locationState ??= 'prompt';
        navigator.permissions.query = q => (q.name === 'geolocation' ? Promise.resolve({ state: window.locationState, addEventListener() {} }) : real(q));
        const read = navigator.geolocation.getCurrentPosition;
        window.reads = 0;
        navigator.geolocation.getCurrentPosition = (...a) => (window.reads++, read(...a));
      });
      const reads = () => w.page.evaluate(() => window.reads);
      const pill = w.page.getByRole('button', { name: 'Remove place' });
      const asks = w.page.getByText(/Add the place you.re at by itself/);
      const open = async () => {
        await w.go(`/trip/${id}`);
        await words(w).waitFor({ timeout: 15_000 });
      };
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Cloud backup' }));
      await w.press(w.dialog.getByRole('button', { name: /Back up|Turn on/ }), 500).catch(() => undefined);
      await w.sees(/Backed up/, 30_000);

      await open();
      await words(w).fill('Tea at the pass.');
      await asks.waitFor({ timeout: 8000 });
      expect((await reads()) === 0, 'no position is read before the yes');
      await w.picture('asked');
      await w.button('Yes');
      await pill.waitFor({ timeout: 8000 });
      await w.sees('Manali');
      expect(!(await asks.count()), 'the question is gone');
      await w.picture('added');
      await w.button('Save moment');
      await w.sees('Tea at the pass.');

      // The next one asks nothing. Taken off, it stays off.
      await words(w).fill('A walk to the river.');
      await pill.waitFor({ timeout: 8000 });
      expect(!(await asks.count()), 'it asks once');
      await w.press(pill, 0);
      await words(w).fill('A walk to the river, and back.');
      await pause(w, 2500);
      expect(!(await pill.count()), 'a place that was taken off stays off');
      await w.button('Save moment');
      await w.sees('A walk to the river, and back.');

      // Another day of the journey: where the phone is now is not where that was.
      await w.press(w.page.getByRole('button', { name: 'Day 2' }).filter({ visible: true }).first());
      const before = await reads();
      await words(w).fill('The long climb of the second day.');
      await pause(w, 2500);
      expect(!(await pill.count()), 'a moment of day 2 gets no place of today');
      expect((await reads()) === before, 'and no position is read for it');
      await w.picture('day-2');
      await w.button('Save moment');
      await w.sees('The long climb of the second day.');
      await w.go('/settings/');
      const place = body => cloud.rows('entries').find(e => e.body === body);
      // The backup sends them by itself, some seconds after Wayfare was opened.
      const all = ['Tea at the pass.', 'A walk to the river, and back.', 'The long climb of the second day.'];
      const began = Date.now();
      while (!all.every(place) && Date.now() - began < 45_000) await pause(w, 250);
      expect(all.every(place), `all three are backed up: ${cloud.rows('entries').map(e => e.body)}`);
      expect(place('Tea at the pass.')?.place_name === 'Manali' && place('Tea at the pass.').latitude != null, `the first has its place: ${JSON.stringify(place('Tea at the pass.'))}`);
      expect(place('A walk to the river, and back.')?.place_name == null, 'the second has none');
      expect(place('The long climb of the second day.')?.place_name == null && place('The long climb of the second day.').latitude == null, 'the one of day 2 has none');

      // Opened again, as Safari does it: its answer is forgotten. Wayfare doesn't ask on top of the browser.
      await open();
      await words(w).fill('Snow since noon.');
      await pill.waitFor({ timeout: 8000 });
      expect(!(await asks.count()), 'after a yes only the browser asks');
      await words(w).fill('');

      // Switched off.
      await w.go('/settings/');
      await w.press(w.page.getByRole('switch', { name: 'Pin moments during journeys' }));
      await open();
      await words(w).fill('Off now.');
      await pause(w, 2500);
      expect(!(await pill.count()) && !(await asks.count()) && (await reads()) === 0, 'switched off, nothing is read or asked');
    },
  },

  'auto-place-told': {
    what: 'a place that comes by itself where location was allowed before: it says so once, and "No thanks" ends the question',
    run: async ({ device }) => {
      const w = await device();
      const state = said => w.context.addInitScript(s => {
        const real = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = q => (q.name === 'geolocation' ? Promise.resolve({ state: s, addEventListener() {} }) : real(q));
      }, said);
      await state('granted');
      await newJourney(w);
      const told = w.page.getByText(/was added by itself/);
      const pill = w.page.getByRole('button', { name: 'Remove place' });
      await words(w).fill('First light.');
      await told.waitFor({ timeout: 8000 });
      await w.picture('told');
      await w.button('Save moment');
      await w.sees('First light.');
      await words(w).fill('Second cup.');
      await pill.waitFor({ timeout: 8000 });
      await pause(w, 400);
      expect(!(await told.count()), 'said once');

      const other = await device();
      await other.context.addInitScript(() => {
        const real = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = q => (q.name === 'geolocation' ? Promise.resolve({ state: 'prompt', addEventListener() {} }) : real(q));
      });
      await newJourney(other);
      await words(other).fill('No, thank you.');
      await other.button('No thanks');
      await other.button('Save moment');
      await other.sees('No, thank you.');
      await words(other).fill('Still not.');
      await pause(other, 2500);
      expect(!(await other.page.getByText(/Add the place you.re at/).count()) && !(await other.page.getByRole('button', { name: 'Remove place' }).count()), 'after "No thanks" it is quiet');
      await other.go('/settings/');
      await other.page.locator('[role=switch][aria-checked=false]').and(other.page.getByRole('switch', { name: 'Pin moments during journeys' })).waitFor({ timeout: 5000 }).catch(() => expect(false, 'and the setting is off'));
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
