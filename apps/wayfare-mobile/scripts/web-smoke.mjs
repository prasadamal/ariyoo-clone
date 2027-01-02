#!/usr/bin/env node
// Uses the web build (dist-web/) like a person would, on an iPhone-sized Safari engine, an Android-sized Chrome engine and a
// computer. Wayfare's server, Google, the weather, the rates and the map are made up (web-smoke/), so nothing reaches a real
// one. Pictures go to web-smoke/ in this app's folder.
//
//   npm run serve:web &   then   node scripts/web-smoke.mjs            every flow, a few side by side
//                                node scripts/web-smoke.mjs journey    only that one
//   WEB_SMOKE_BROWSERS=chromium   only that engine (default: chromium, webkit, firefox)
// Needs Playwright (the web workflow installs it; it is not a dependency of the app).
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { makeNet } from './web-smoke/fake-net.mjs';
import { attachServices, walk } from './web-smoke/fake-services.mjs';
import { makeCloud, makePerson } from './web-smoke/fake-cloud.mjs';
import { flows } from './web-smoke/flows.mjs';

const playwright = createRequire(import.meta.url)('playwright');
const BASE = (process.env.WAYFARE_WEB_BASE_URL || '/wayfare/app').replace(/\/$/, '');
const ORIGIN = process.env.WAYFARE_WEB_ORIGIN || 'http://localhost:4174';
const OUT = new URL('../web-smoke', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const engines = (process.env.WEB_SMOKE_BROWSERS || 'chromium,webkit,firefox').split(',');
const DEVICES = {
  chromium: { phone: 'Pixel 7' },
  webkit: { phone: 'iPhone 15' },
  // Playwright has no phone with Firefox: this is one, by its size, its touch screen and the name it gives.
  firefox: { phone: null },
};
const FIREFOX_PHONE = { userAgent: 'Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0', viewport: { width: 412, height: 839 }, deviceScaleFactor: 2.625, hasTouch: true };

// ---- One flow in one engine: a process of its own, so a few run side by side.
const [only, engineName] = process.argv.slice(2);
if (engineName) {
  const flow = flows[only];
  const browser = await playwright[engineName].launch({
    chromium: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(flow.args ?? [])], ...(flow.wholeBrowser ? { channel: 'chromium' } : {}) },
    // A finger, not a mouse.
    firefox: { firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 } },
  }[engineName] ?? {});
  const problems = [];
  const doubts = [];
  const opened = [];
  /** A phone (or `computer: true`) with a Wayfare of its own. `cloud`: the server it talks to. */
  const device = async ({ cloud = makeCloud(makePerson()), signedIn = true, computer = false, options = {} } = {}) => {
    // Safari's and Firefox's engines: what the offline helper asks for goes past Playwright there. WEB_SMOKE_NET=1 tries it in Chrome's.
    const net = engineName !== 'chromium' || process.env.WEB_SMOKE_NET ? await makeNet() : null;
    const { defaultBrowserType: _b, ...phone } = engineName === 'firefox' ? FIREFOX_PHONE : playwright.devices[DEVICES[engineName].phone];
    const context = await browser.newContext({ ...(computer ? { viewport: { width: 1280, height: 860 } } : phone), timezoneId: 'Asia/Kolkata', locale: 'en-IN', acceptDownloads: true, ...net?.options, ...options });
    if (engineName === 'chromium') await context.grantPermissions(['geolocation', 'microphone', 'notifications']);
    // With a network of its own nothing is played on Playwright's side, so there is one way for every call.
    await cloud.attach(net ?? context);
    await attachServices(net ?? context);
    await context.addInitScript(walk);
    if (signedIn) await cloud.signIn(context);
    const page = await context.newPage();
    const watch = p => {
      p.on('pageerror', e => {
        // Safari's word for a question that was under way when the page was left.
        if (engineName === 'webkit' && /due to access control checks\./.test(e.message)) return;
        // The same for the phone's storage and the offline helper: the page that asked is already gone ("stopped").
        if (engineName === 'webkit' && e.message === 'Context is stopped') return;
        problems.push(`error in the page: ${(e.stack || e.message).slice(0, 700)}`);
      });
      p.on('console', m => {
        // Expected: a made-up "not found", what a browser says when the network is switched off for the offline flow, and
        // Safari's word on a line in the page's head that is for Chrome. Firefox reports each picture still on its way when
        // the page is left as a failure of the offline helper.
        if (engineName === 'firefox' && /A ServiceWorker intercepted the request and encountered an unexpected error/.test(m.text())) return;
        // Firefox's words for a question nobody answered ("Failed to load resource" elsewhere), and for the worker a flow takes away.
        if (engineName === 'firefox' && /CORS request did not succeed|no-such-file\.js/.test(m.text())) return;
        // Firefox also says this when a page is left while a picture is still coming in. Whether the picture is whole is looked at below.
        const doubted = (engineName === 'firefox' && /Image corrupt or truncated.*file: "([^"]+)"/.exec(m.text())?.[1]) || '';
        if (doubted.startsWith(`${ORIGIN}${BASE}/`)) return void doubts.push({ page: p, file: doubted });
        if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|WebSocket|"interactive-widget" not recognized/.test(m.text())) problems.push(`console: ${m.text().slice(0, 400)}`);
      });
    };
    watch(page);
    const app = `${ORIGIN}${BASE}`;
    const visible = locator => locator.filter({ visible: true });
    const press = async (locator, wait) => {
      const l = visible(locator).first();
      await l.waitFor({ timeout: 10_000 });
      if (computer || engineName === 'firefox') await l.click({ timeout: 8000 });
      else await l.tap({ timeout: 8000 });
      if (wait) await page.waitForTimeout(wait);
    };
    const w = {
      context, page, app, cloud, net, watch, visible, computer,
      go: async (path = '/') => {
        await page.goto(app + path);
        await page.waitForFunction(() => !document.getElementById('wf-splash'), null, { timeout: 30_000 });
      },
      button: (name, wait) => press(page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }), wait),
      text: (what, wait) => press(page.getByText(what, typeof what === 'string' ? { exact: true } : {}), wait),
      press,
      // On the page itself: words still in the writing box (a browser counts them as its text) don't tell that a moment was saved.
      sees: async (what, timeout = 10_000) => visible(page.getByText(what)).and(page.locator(':not(textarea)')).first().waitFor({ timeout }).catch(() => { throw new Error(`"${what}" is not on the page: ${page.url()}`); }),
      gone: async (what, timeout = 10_000) => page.waitForFunction(t => !document.body.innerText.includes(t), what, { timeout }),
      dialog: page.locator('[role=alertdialog]'),
      picture: name => page.screenshot({ path: `${OUT}/${engineName}-${only}${name ? `-${name}` : ''}.png` }),
    };
    opened.push(w);
    return w;
  };
  /** Whether a picture of ours can be drawn to its last line, also where the page shows it now. */
  const whole = (page, file) =>
    page.evaluate(async address => {
      const kept = await fetch(address);
      const photo = await kept.blob();
      const end = new Uint8Array(await photo.slice(-2).arrayBuffer());
      const shown = await Promise.all([...document.images].filter(i => i.src === address).map(i => i.decode().then(() => true, () => false)));
      const drawn = await createImageBitmap(photo).then(b => b.width > 0, () => false);
      return kept.ok && drawn && shown.every(Boolean) && (photo.type !== 'image/jpeg' || (end[0] === 0xff && end[1] === 0xd9));
    }, file);
  let failed = null;
  try {
    await flow.run({ device, engine: engineName, browser, OUT, file: name => new URL(`./web-smoke/${name}`, import.meta.url).pathname, read: path => readFileSync(path, 'utf8'), bytes: path => readFileSync(path), ORIGIN, BASE });
  } catch (error) {
    failed = error;
  }
  for (const { page, file } of doubts) if (!(await whole(page, file).catch(() => false))) problems.push(`this picture is damaged: ${file}`);
  for (const w of opened) {
    if (failed) await w.page.screenshot({ path: `${OUT}/${engineName}-${only}-FAILED-${opened.indexOf(w)}.png` }).catch(() => undefined);
    if (failed) problems.push(`the last questions to the made-up server: ${w.cloud.calls.slice(-12).join(', ')}`);
    if (w.net?.refused.size) problems.push(`nobody answers for: ${[...w.net.refused].slice(0, 5).join(', ')}`);
    if (w.cloud.unknown.length) problems.push(`the made-up server doesn't know: ${[...new Set(w.cloud.unknown)].join(', ')}`);
  }
  await browser.close();
  if (failed) console.log(`${failed.stack || failed}`.slice(0, 1500));
  for (const p of new Set(problems)) console.log(p);
  process.exit(failed || problems.length ? 1 : 0);
}

// ---- Every flow, a few at a time.
const wanted = engines.flatMap(engine => Object.keys(flows).filter(name => (!only || only.split(',').includes(name)) && (!flows[name].only || flows[name].only.includes(engine))).map(name => ({ engine, name })));
if (!wanted.length) {
  console.error(`No such flow. There are: ${Object.keys(flows).join(', ')}`);
  process.exit(1);
}
let bad = 0;
const next = async () => {
  for (let job = wanted.shift(); job; job = wanted.shift()) {
    const { engine, name } = job;
    const from = Date.now();
    let said = '';
    const code = await new Promise(resolve => {
      const child = spawn(process.execPath, [new URL(import.meta.url).pathname, name, engine], { env: process.env });
      const stop = setTimeout(() => child.kill('SIGKILL'), 120_000);
      child.stdout.on('data', d => (said += d));
      child.stderr.on('data', d => (said += d));
      child.on('close', c => {
        clearTimeout(stop);
        resolve(c ?? 1);
      });
    });
    if (code) bad++;
    console.log(`${code ? 'FAILED' : 'ok    '} ${engine} ${name}: ${flows[name].what} (${Math.round((Date.now() - from) / 1000)} s)${said ? `\n${said.trim().replace(/^/gm, '       ')}` : ''}`);
  }
};
await Promise.all(Array.from({ length: Math.max(1, Math.min(4, availableParallelism())) }, next));
console.log(bad ? `${bad} failed` : 'Everything works');
process.exit(bad ? 1 : 0);
