// Fails if any page links to a local file or page that does not exist, or to a missing #anchor.
//   node tools/check-links.mjs
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { htmlPages, root, urlOf } from './pages.mjs';

const pages = htmlPages();
const ids = Object.fromEntries(pages.map(p => [urlOf(p), new Set([...readFileSync(join(root, p), 'utf8').matchAll(/\sid="([^"]+)"/g)].map(m => m[1]))]));
const problems = [];

for (const page of pages) {
  const html = readFileSync(join(root, page), 'utf8');
  const refs = [...html.matchAll(/\s(?:href|src|content)="((?:0; url=)?[^"]+)"/g)].map(m => m[1]);
  // srcset="small.webp 480w, large.webp 960w": every size has to exist.
  for (const [, set] of html.matchAll(/\s(?:image)?srcset="([^"]+)"/gi)) refs.push(...set.split(',').map(s => s.trim().split(/\s+/)[0]));
  for (const ref of refs) {
    if (/^#[0-9a-f]{3,6}$/i.test(ref)) continue; // a colour, not an anchor
    if (/^(mailto:|tel:|data:|#?$)/.test(ref) || (/^https?:/.test(ref) && !ref.startsWith('https://ariyoo.app/'))) continue;
    if (!/^(https:\/\/ariyoo\.app\/|\/|\.|[a-z0-9-]+\.(html|png|webp|jpg|css)|#)/i.test(ref)) continue;
    const local = ref.replace('https://ariyoo.app', '').replace(/^0; url=/, '');
    const [pathAndQuery, anchor] = local.split('#');
    const path = pathAndQuery.split('?')[0];
    let file = path.startsWith('/') ? join(root, path) : normalize(join(root, dirname(page), path));
    let url = path ? (path.startsWith('/') ? path : '/' + normalize(join(dirname(page), path))) : urlOf(page);
    if (path && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (path && !existsSync(file)) { problems.push(`${page}: missing ${ref}`); continue; }
    url = url.replace(/index\.html$/, '');
    if (anchor && ids[url] && !ids[url].has(anchor)) problems.push(`${page}: ${url} has no #${anchor}`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Links OK across ${pages.length} pages.`);
