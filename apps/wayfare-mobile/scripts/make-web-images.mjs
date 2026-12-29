#!/usr/bin/env node
// Draws the web version's pictures into public/ from Wayfare's own artwork. Run it again only when the logo or the
// covers change (the results are committed):
//
//   node scripts/make-web-images.mjs        (needs Playwright, like scripts/web-smoke.mjs)
//
// - icons/: the Home Screen and browser icons, the shortcuts, and the logo of the launch screen in index.html.
// - splash/apple-splash-<width>x<height>@<scale>.png: iPhone launch screens, one per screen size. iPhone shows the one
//   that fits while Wayfare opens from the Home Screen. Same layout as #wf-splash in index.html, so the logo doesn't
//   move when the page takes over. scripts/build-web.mjs adds a <link> for each file here.
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');

const root = new URL('..', import.meta.url).pathname;
const pub = join(root, 'public');
// Portrait screen sizes in points and their scale: every iPhone that runs a current iOS, and older sizes.
const IPHONES = [
  [440, 956, 3], [430, 932, 3], [420, 912, 3], [402, 874, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2], [320, 568, 2],
];
const dataUrl = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
const icon = dataUrl(join(root, 'assets/icon.png'));
const browser = await chromium.launch();

async function draw(html, { width, height, scale = 1, transparent = false }, out) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(`<!doctype html><html><body style="margin:0;overflow:hidden">${html}</body></html>`);
  await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
  await page.screenshot({ path: out, omitBackground: transparent });
  await page.close();
  console.log(out.slice(root.length));
}

/** The mark fills 70% of icon.png and sits a little right of the middle: `share` of the new picture is the mark. */
const MARK = { left: 153 / 1024, top: 312 / 1024, width: 717 / 1024, height: 400 / 1024 };
const mark = (size, share) => {
  const full = (size * share) / MARK.width;
  return `<div style="position:relative;width:${size}px;height:${size}px;background:#fff;overflow:hidden"><img src="${icon}" style="position:absolute;width:${full}px;height:${full}px;left:${(size - full * MARK.width) / 2 - full * MARK.left}px;top:${(size - full * MARK.height) / 2 - full * MARK.top}px"></div>`;
};
mkdirSync(join(pub, 'icons'), { recursive: true });
for (const [name, size, share] of [['icon-512', 512, 0.78], ['icon-192', 192, 0.78], ['icon-maskable-512', 512, 0.58], ['apple-touch-icon', 180, 0.76], ['favicon-48', 48, 0.94]]) {
  await draw(mark(size, share), { width: size, height: size }, join(pub, `icons/${name}.png`));
}
for (const name of ['moment', 'journey', 'record', 'notes']) {
  await draw(
    `<div style="width:96px;height:96px;border-radius:48px;background:#6a01a3;display:flex;align-items:center;justify-content:center"><img src="${dataUrl(join(root, `assets/shortcuts/${name}.png`))}" style="width:96px;height:96px"></div>`,
    { width: 96, height: 96, transparent: true },
    join(pub, `icons/shortcut-${name}.png`)
  );
}
const splashWide = 660;
const splashTall = Math.round((splashWide * MARK.height) / MARK.width);
await draw(
  `<div style="position:relative;width:${splashWide}px;height:${splashTall}px;overflow:hidden;background:#fff"><img src="${icon}" style="position:absolute;width:${splashWide / MARK.width}px;left:${(-splashWide * MARK.left) / MARK.width}px;top:${(-splashWide * MARK.top) / MARK.width}px"></div>`,
  { width: splashWide, height: splashTall },
  join(pub, 'icons/splash.png')
);

const splash = dataUrl(join(pub, 'icons/splash.png'));
const splashDir = join(pub, 'splash');
rmSync(splashDir, { recursive: true, force: true });
mkdirSync(splashDir);
for (const [w, h, s] of IPHONES) {
  await draw(
    `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#fff"><img src="${splash}" style="width:52vw;max-width:220px;height:auto"></div>`,
    { width: w, height: h, scale: s },
    join(splashDir, `apple-splash-${w}x${h}@${s}.png`)
  );
}
await browser.close();
console.log(`${readdirSync(splashDir).length} iPhone launch screens`);
