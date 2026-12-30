#!/usr/bin/env node
// Builds the browser version of Wayfare (for iPhone and computers) into dist-web/.
// It is served from a path on ariyoo.app: /wayfare/app unless WAYFARE_WEB_BASE_URL says otherwise.
//
//   npm run build:web
//   WAYFARE_WEB_BASE_URL=/somewhere npm run build:web
//
// 1. Exports the app for the web with that base path (app.config.ts reads WAYFARE_WEB_BASE_URL) and the public settings
//    of the store build (eas.json). metro.config.js puts src/web/ in the place of what only a phone has.
// 2. Fills the base path into the files in public/.
// 3. Fonts as WOFF2; out of assets/node_modules/, which some hosts won't serve.
// 4. The map's library goes into map/.
// 5. index.html: the icon font starts loading with the page, and the iPhone launch screens are listed.
// 6. Copies index.html into a folder for each screen, so a reload or a link opens Wayfare on a plain static host.
//    A screen with an id in its address comes through the site's 404 page (public/open-link.js), or from the offline
//    helper once that is there.
// 7. Fills in the offline helper's list of files and version, and checks that everything is there.
// No Expo account or EAS build is used: this runs on any computer or in GitHub Actions.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'dist-web');
const base = (process.env.WAYFARE_WEB_BASE_URL || '/wayfare/app').replace(/\/$/, '');
const fail = why => {
  console.error(why);
  process.exit(1);
};
if (!/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(base)) fail(`WAYFARE_WEB_BASE_URL must look like /wayfare/app (got "${base}")`);

const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
// The same public settings as the store build. None of these is a secret.
const env = { ...process.env };
for (const [key, value] of Object.entries(JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8')).build.production.env)) if (key.startsWith('EXPO_PUBLIC_') && !env[key]) env[key] = value;
if (!env.EXPO_PUBLIC_SUPABASE_URL || !env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) fail('eas.json has no EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID for production');
Object.assign(env, { WAYFARE_WEB_BASE_URL: base, EXPO_PUBLIC_WEB_BASE_URL: base, EXPO_PUBLIC_WEB_BUILD: stamp.replace('T', '').slice(0, 8), NODE_ENV: 'production', CI: '1', EXPO_NO_TELEMETRY: '1' });

rmSync(out, { recursive: true, force: true });
const exported = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', out, '--clear'], { cwd: root, stdio: 'inherit', env });
if (exported.status !== 0) process.exit(exported.status ?? 1);

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
const text = file => readFileSync(file, 'utf8');
const md5 = content => createHash('md5').update(content).digest('hex');

for (const file of walk(out)) {
  if (!['.html', '.json', '.js'].includes(extname(file)) || file.includes('/_expo/')) continue;
  if (text(file).includes('__BASE__')) writeFileSync(file, text(file).split('__BASE__').join(base));
}

// The map (src/web/mapLibre.ts loads map/start.js).
const mapPackage = join(root, 'node_modules/maplibre-gl/dist');
for (const [from, to] of [['maplibre-gl.mjs', 'maplibre-gl.js'], ['maplibre-gl-worker.mjs', 'maplibre-gl-worker.js']]) {
  const code = text(join(mapPackage, from)).replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
  if (/from\s*["']\.\//.test(code)) fail(`${from} loads another file now: copy that too`);
  writeFileSync(join(out, 'map', to), code);
}
copyFileSync(join(mapPackage, 'maplibre-gl.css'), join(out, 'map/maplibre-gl.css'));

// Fonts as WOFF2 under a new name; the code is pointed at them below.
const require = createRequire(import.meta.url);
const subsetFont = require('subset-font');
const fontverter = require('fontverter');
const renames = new Map(); // old address → new address
const packages = join(out, 'assets/node_modules');
const fonts = walk(out).filter(f => f.endsWith('.ttf'));
let bytes = [0, 0];
// Handwriting is only for letters: the Latin and Devanagari it has, in fewer bytes.
const letters = [[0x20, 0x7e], [0xa0, 0x24f], [0x300, 0x36f], [0x900, 0x97f], [0x1cd0, 0x1cff], [0x1e00, 0x1eff], [0x2000, 0x206f], [0x20a0, 0x20cf], [0x2190, 0x21ff], [0xa8e0, 0xa8ff]];
let keep = '';
for (const [from, to] of letters) for (let c = from; c <= to; c++) keep += String.fromCodePoint(c);
for (const file of fonts) {
  const source = readFileSync(file);
  const woff2 = file.includes('/@expo-google-fonts/') ? await subsetFont(source, keep, { targetFormat: 'woff2' }) : await fontverter.convert(source, 'woff2');
  const to = join(dirname(file), basename(file).replace(/\.[0-9a-f]{32}\.ttf$/, `.${md5(woff2)}.woff2`));
  if (to === file) fail(`${file} has no content hash in its name`);
  writeFileSync(to, woff2);
  rmSync(file);
  renames.set(`${base}/${relative(out, file)}`, `${base}/${relative(out, to)}`);
  bytes = [bytes[0] + source.length, bytes[1] + woff2.length];
}
if (!fonts.some(f => f.includes('MaterialCommunityIcons'))) fail('The icon font is not in the web build');
console.log(`Fonts: ${fonts.length} files, ${Math.round(bytes[0] / 1024)} KB → ${Math.round(bytes[1] / 1024)} KB`);

if (existsSync(packages)) renameSync(packages, join(out, 'assets/pkg'));
const scripts = join(out, '_expo/static/js/web');
{
  // A file's new name can stand in another file (the start of the app names the parts it loads later): names first, then
  // what is inside them, until nothing changes any more.
  let files = new Map(readdirSync(scripts).filter(f => f.endsWith('.js')).map(name => [name, text(join(scripts, name))]));
  for (const [name, code] of files) {
    let now = code;
    for (const [from, to] of renames) {
      if (!now.includes(`"${from}"`)) continue;
      now = now.split(`"${from}"`).join(`"${to}"`);
      renames.delete(from);
    }
    files.set(name, now.split(`${base}/assets/node_modules/`).join(`${base}/assets/pkg/`));
  }
  if (renames.size) fail(`The code doesn't name these fonts, so they couldn't be renamed: ${[...renames.keys()].join(', ')}`);
  let html = text(join(out, 'index.html'));
  const hashOf = name => /[-.]([0-9a-f]{32})\.js$/.exec(name)?.[1];
  // Parts without other parts in them first, the app's own start last.
  const waiting = new Set(files.keys());
  while (waiting.size) {
    const ready = [...waiting].filter(name => ![...waiting].some(other => other !== name && hashOf(other) && files.get(name).includes(hashOf(other))));
    if (!ready.length) fail(`These parts name each other: ${[...waiting].join(', ')}`);
    for (const name of ready) {
      const old = hashOf(name);
      const code = files.get(name);
      const fresh = md5(code);
      waiting.delete(name);
      rmSync(join(scripts, name));
      writeFileSync(join(scripts, old ? name.replace(old, fresh) : name), code);
      if (!old) continue;
      for (const [other, inside] of files) if (other !== name) files.set(other, inside.split(old).join(fresh));
      html = html.split(old).join(fresh);
    }
  }
  writeFileSync(join(out, 'index.html'), html);
}

{
  const icons = walk(out).filter(f => /MaterialCommunityIcons\.[0-9a-f]{32}\.woff2$/.test(f));
  if (icons.length !== 1) fail(`Found ${icons.length} icon fonts to load with the page`);
  const links = icons.map(f => `<link rel="preload" href="${base}/${relative(out, f)}" as="font" type="font/woff2" crossorigin />`);
  const splashes = readdirSync(join(out, 'splash'))
    .map(f => f.match(/^apple-splash-(\d+)x(\d+)@(\d)\.png$/))
    .filter(Boolean)
    .map(([file, w, h, s]) => `<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${s}) and (orientation: portrait)" href="${base}/splash/${file}" />`);
  if (splashes.length < 10) fail('iPhone launch screens missing from public/splash (run node scripts/make-web-images.mjs)');
  let html = text(join(out, 'index.html'));
  for (const [mark, lines] of [['<!-- font preloads -->', links], ['<!-- apple-touch-startup-image -->', splashes]]) {
    if (!html.includes(mark)) fail(`index.html has no "${mark}"`);
    html = html.replace(mark, lines.join('\n    '));
  }
  writeFileSync(join(out, 'index.html'), html);
}

// One copy of index.html per screen. Expo Router addresses drop "(group)" folders: app/(tabs)/journal.tsx → /journal.
const appDir = join(root, 'app');
const screens = new Set(
  walk(appDir)
    .map(f => relative(appDir, f).replace(/\.tsx$/, ''))
    .filter(r => !r.split('/').some(part => /^[_+[]/.test(part)))
    .map(r => r.split('/').filter(part => !/^\(.*\)$/.test(part)).join('/').replace(/(^|\/)index$/, ''))
    .filter(Boolean)
);
// The shortcuts of public/manifest.json.
for (const { url } of JSON.parse(text(join(out, 'manifest.json'))).shortcuts) screens.add(url.slice(base.length + 1));
for (const screen of screens) {
  mkdirSync(join(out, screen), { recursive: true });
  copyFileSync(join(out, 'index.html'), join(out, screen, 'index.html'));
}

// The offline helper stores, at install, what Wayfare needs to open with no network. Its version (the build time, then a
// fingerprint of those files) changes with any of them, so each new build installs fresh copies.
{
  const LATER = ['icons/icon-512.png', 'icons/icon-maskable-512.png']; // for installing only
  const offline = walk(out)
    .map(f => relative(out, f))
    .filter(
      f =>
        f.startsWith('_expo/static/') ||
        (f.startsWith('assets/') && !(f.endsWith('.woff2') && !/MaterialCommunityIcons|Kalam/.test(f))) ||
        ['manifest.json', 'open-link.js', 'register-sw.js', 'photo-worker.js', 'data/towns.json'].includes(f) ||
        (f.startsWith('icons/') && !LATER.includes(f) && !f.includes('shortcut-'))
    )
    .sort();
  if (!offline.some(f => f.endsWith('.wasm'))) fail('The offline list is missing the database (wa-sqlite.wasm)');
  const print = createHash('md5');
  for (const f of ['index.html', ...offline]) print.update(f).update(readFileSync(join(out, f)));
  const version = `${stamp}-${print.digest('hex').slice(0, 10)}`;
  const helper = join(out, 'sw.js');
  const filled = text(helper)
    .replace("const VERSION = 'dev'; // filled in by the build", `const VERSION = '${version}';`)
    .replace('const PRECACHE = []; // filled in by the build', `const PRECACHE = ${JSON.stringify(offline.map(f => `${base}/${f}`))};`);
  if (filled.includes("'dev'") || filled.includes('PRECACHE = []')) fail('Could not fill in the offline list in sw.js');
  writeFileSync(helper, filled);
  const size = offline.reduce((sum, f) => sum + statSync(join(out, f)).size, 0);
  console.log(`Offline helper: ${offline.length} files, ${(size / 1024 / 1024).toFixed(1)} MB, version ${version}`);
}

const must = ['index.html', 'manifest.json', 'sw.js', 'open-link.js', 'register-sw.js', 'photo-worker.js', 'settings/index.html', 'journal/index.html', 'auth-callback/index.html', 'icons/icon-512.png', 'icons/splash.png', 'icons/apple-touch-icon.png', 'map/start.js', 'map/maplibre-gl.js', 'data/towns.json'];
const missing = must.filter(f => !existsSync(join(out, f)));
if (missing.length) fail(`Missing from the web build: ${missing.join(', ')}`);
const entry = text(join(out, 'index.html')).match(new RegExp(`src="${base}/(_expo/static/js/web/[^"]+)"`))?.[1];
if (!entry || !existsSync(join(out, entry))) fail(`index.html does not load the app from ${base}/_expo/`);
// By this name register-sw.js knows that the app's code has run.
if (!text(join(out, entry)).includes('.__r=')) fail(`${entry} no longer sets __r, which public/register-sw.js looks for`);
const leftovers = walk(out).filter(f => !f.includes('/_expo/') && ['.html', '.json', '.js'].includes(extname(f)) && text(f).includes('__BASE__'));
if (leftovers.length) fail(`Base path not filled in: ${leftovers.join(', ')}`);
console.log(`Web build ready in dist-web/ (served from ${base}/, ${screens.size} screen addresses)`);
