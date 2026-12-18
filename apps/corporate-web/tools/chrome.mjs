// Keeps the shared parts of every information page identical: the head tags (icons, font, stylesheet),
// the header with its app launcher and menu, and the footer. Edit them once in tools/chrome/, then run:
//   node tools/chrome.mjs           rewrite every page
//   node tools/chrome.mjs --check   fail if any page is out of date (the unit tests run this)
// The menu link for the page's section gets aria-current, so each page shows where you are.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { infoPages, root, urlOf } from './pages.mjs';

const part = name => readFileSync(join(root, 'tools', 'chrome', `${name}.html`), 'utf8').trimEnd();
const PARTS = { head: part('head'), header: part('header'), footer: part('footer') };

/** Which main-menu link a page belongs under. */
const SECTIONS = [
  ['/trust/', /^\/(trust|legal)\/|^\/(wayfare|anyrate)\/(privacy|terms|delete-account)\//],
  ['/apps/', /^\/(apps|wayfare|twotickets)\//],
  ['/support/', /^\/(support|testers)\//],
  ['/company/', /^\/(company|press)\//],
  ['/updates/', /^\/updates\//],
];

export function headerFor(url) {
  const section = SECTIONS.find(([, re]) => re.test(url))?.[0];
  return PARTS.header.replace(/<nav class="nav" aria-label="Main">[\s\S]*?<\/nav>/, nav =>
    nav.replace(/<a href="([^"]+)">/g, (a, href) =>
      href === url ? `<a href="${href}" aria-current="page">` : href === section ? `<a href="${href}" aria-current="true">` : a));
}

const block = (name, body) => `<!-- chrome:${name} -->\n${body}\n<!-- /chrome:${name} -->`;
const marked = name => new RegExp(`<!-- chrome:${name} -->[\\s\\S]*?<!-- /chrome:${name} -->`);
// Pages written before the markers existed: the same parts without markers.
const legacy = {
  head: /  <meta name="theme-color"[^\n]*\n[\s\S]*?<link rel="stylesheet" href="\/css\/site\.css">/,
  header: /(?:<a class="skip" href="#main">Skip to content<\/a>\n)?<header class="site-header">[\s\S]*?<\/header>/,
  footer: /<footer class="site-footer">[\s\S]*?<\/footer>/,
};

export function render(page, html) {
  const url = urlOf(page);
  const bodies = { head: PARTS.head, header: headerFor(url), footer: PARTS.footer };
  for (const name of ['head', 'header', 'footer']) {
    const re = marked(name).test(html) ? marked(name) : legacy[name];
    if (!re.test(html)) throw new Error(`${page}: can't find the ${name} to replace`);
    html = html.replace(re, () => block(name, bodies[name]));
  }
  return html;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const check = process.argv.includes('--check');
  const stale = [];
  for (const page of infoPages()) {
    const file = join(root, page);
    const before = readFileSync(file, 'utf8');
    const after = render(page, before);
    if (after === before) continue;
    stale.push(page);
    if (!check) writeFileSync(file, after);
  }
  if (check && stale.length) {
    console.error(`Out of date (run node tools/chrome.mjs):\n${stale.join('\n')}`);
    process.exit(1);
  }
  console.log(check ? 'Header and footer match on every page.' : `Updated ${stale.length} page(s).`);
}
