// Draws assets/og-image.png, the picture chat apps show for a link to ariyoo.app. Run it again when the words or the
// app's first screen change (the result is committed):
//   node apps/corporate-web/tools/link-pictures.mjs        (needs Playwright; INTER_FONTS=<folder with Inter_400Regular.ttf …>)
// Then make the file small (chat apps skip a big one): 256 colours are enough, and bring it under 300 KB.
// Nothing in it goes out of date by itself: no dates, no "coming soon".
// assets/og-wayfare.jpg is Wayfare's Google Play banner (branch wayfare-play-screenshots), cut to 1200 x 630.
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const site = fileURLToPath(new URL('..', import.meta.url))
const data = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`
const fonts = process.env.INTER_FONTS
const files = fonts ? readdirSync(fonts, { recursive: true }) : []
const faces = [[400, 'Inter_400Regular.ttf'], [700, 'Inter_700Bold.ttf']]
  .map(([weight, name]) => [weight, files.find((f) => f.endsWith(name))])
  .filter(([, file]) => file)
  .map(([weight, file]) => `@font-face{font-family:Inter;font-weight:${weight};src:url(${data(`${fonts}/${file}`, 'font/ttf')})}`)
  .join('')

const html = `<!doctype html><style>${faces}
  * { box-sizing: border-box; margin: 0 }
  body { width: 1200px; height: 630px; overflow: hidden; position: relative; color: #fff; font-family: Inter, system-ui, sans-serif; background: linear-gradient(135deg, #7d17b8, #6a01a3 45%, #3f0263) }
  .words { position: absolute; left: 72px; top: 70px; width: 740px }
  .name { display: flex; align-items: center; gap: 20px; font-size: 42px; font-weight: 700; letter-spacing: -.5px }
  .name img { width: 84px; height: 84px; padding: 12px; border-radius: 22px; background: #fff }
  h1 { margin-top: 52px; font-size: 77px; line-height: 90px; font-weight: 700; letter-spacing: -2px }
  p { margin-top: 24px; font-size: 32px; line-height: 43px; color: #ffffffe0 }
  .pill { display: inline-block; margin-top: 28px; padding: 9px 24px; border-radius: 99px; background: #fff; color: #3f0263; font-size: 25px; font-weight: 700 }
  .phone { position: absolute; left: 846px; top: 74px; width: 288px; padding: 10px; border-radius: 40px; background: #111; transform: rotate(4deg); box-shadow: 0 30px 70px #00000066 }
  .phone img { display: block; width: 268px; border-radius: 30px }
</style>
<div class="words">
  <div class="name"><img src="${data(site + 'assets/brand/logo-256.png', 'image/png')}">Ariyoo</div>
  <h1>Interesting apps,<br>made with care.</h1>
  <p>Wayfare, your travel companion.<br>TwoTickets, for people who love films.</p>
  <div class="pill">ariyoo.app · Kochi</div>
</div>
<div class="phone"><img src="${data(site + 'assets/wayfare/journeys.webp', 'image/webp')}"></div>`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.setContent(html)
await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]))
await page.screenshot({ path: site + 'assets/og-image.png' })
await browser.close()
console.log('assets/og-image.png')
