#!/usr/bin/env node
// Google Play feature graphic (1024 x 500) for Wayfare: the app's own look (white, purple #6a01a3, orange
// #fe9f41, glass pills), the in-app logo, one of the founder's trek photos and the "from Ariyoo" badge.
// Renders with Playwright's Chromium (npm i -D playwright, or a global install). Text uses Inter if installed.
//   node scripts/feature-graphic.mjs
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
import { execSync } from 'child_process'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const data = (file, type) => `data:${type};base64,${fs.readFileSync(path.join(root, file)).toString('base64')}`
const mark = data('assets/logo-mark.png', 'image/png')
const ariyoo = data('assets/ariyoo-logo.png', 'image/png')
const photo = data('assets/covers/mountains.jpg', 'image/jpeg')

const html = `<!doctype html><html><head><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1024px; height: 500px; overflow: hidden; background: #ffffff; font-family: Inter, system-ui, sans-serif; color: #1c1917; }
  .left { position: absolute; left: 64px; top: 0; bottom: 0; width: 470px; display: flex; flex-direction: column; justify-content: center; gap: 18px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { width: 64px; height: 36px; object-fit: contain; }
  .brand span { font-size: 30px; font-weight: 800; letter-spacing: -0.8px; }
  h1 { font-size: 50px; line-height: 1.04; font-weight: 900; letter-spacing: -1.8px; }
  h1 em { font-style: normal; color: #6a01a3; }
  p { font-size: 21px; line-height: 1.4; color: #52525b; max-width: 430px; }
  .from { display: flex; align-items: center; gap: 8px; font-size: 16px; color: #71717a; margin-top: 6px; }
  .from i { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 7px; background: #fff; border: 1px solid #e5e5ea; }
  .from i img { width: 18px; height: 18px; }
  .from b { color: #1c1917; font-size: 18px; font-weight: 800; }
  .photo { position: absolute; right: 0; top: 0; width: 430px; height: 500px; border-radius: 40px 0 0 40px; overflow: hidden;
           background: url(${photo}) 30% 50% / cover; }
  .photo::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(28,25,23,0.45)); }
  .glass { position: absolute; z-index: 1; display: flex; align-items: center; gap: 10px; padding: 12px 18px; border-radius: 22px;
           background: rgba(255,255,255,0.78); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
           border: 1px solid rgba(255,255,255,0.7); box-shadow: 0 12px 34px rgba(28,25,23,0.22); font-size: 17px; font-weight: 700; }
  .glass small { display: block; font-size: 13px; font-weight: 600; color: #52525b; margin-top: 2px; }
  .dot { width: 12px; height: 12px; border-radius: 6px; background: #fe9f41; flex: none; }
  .tick { width: 26px; height: 26px; border-radius: 13px; background: #6a01a3; color: #fff; display: grid; place-items: center; font-size: 15px; flex: none; }
  .day { right: 236px; top: 64px; }
  .saved { right: 40px; bottom: 54px; }
</style></head><body>
  <div class="left">
    <div class="brand"><img src="${mark}" alt=""><span>Wayfare</span></div>
    <h1>The trip journal that works with <em>no signal.</em></h1>
    <p>Moments, photos, voice notes, your route and spends. All offline, all yours.</p>
    <div class="from">from <i><img src="${ariyoo}" alt=""></i><b>Ariyoo</b></div>
  </div>
  <div class="photo"></div>
  <div class="glass day"><span class="dot"></span><div>Day 3 of 6<small>Hampta Pass trek</small></div></div>
  <div class="glass saved"><span class="tick">✓</span><div>Moment saved<small>No signal · backs up later</small></div></div>
</body></html>`

const require = createRequire(import.meta.url)
let playwright
try {
  playwright = require('playwright')
} catch {
  playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'))
}
const browser = await playwright.chromium.launch()
const page = await browser.newPage({ viewport: { width: 1024, height: 500 } })
await page.setContent(html)
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: path.join(root, 'store/feature-graphic.png') })
await browser.close()
console.log('Wrote store/feature-graphic.png')
