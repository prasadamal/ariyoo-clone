// Every HTML page of the site (relative paths), shared by the checks and tools/chrome.mjs.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', 'tests', 'tools', 'assets', 'css']);
export function htmlPages(dir = '') {
  return readdirSync(join(root, dir)).flatMap(name => {
    const rel = dir ? `${dir}/${name}` : name;
    if (statSync(join(root, rel)).isDirectory()) return SKIP.has(name) ? [] : htmlPages(rel);
    return name.endsWith('.html') ? [rel] : [];
  });
}
/** The address a page is served at: wayfare/privacy/index.html -> /wayfare/privacy/ */
export const urlOf = page => '/' + page.replace(/index\.html$/, '');

/** Old addresses that only forward to a new page. */
export const MOVED = ['apps.html', 'company.html', 'careers.html', 'press.html', 'contact.html', 'trust.html', 'legal.html',
  // /apps/<name>/ works for every app; these two apps have short addresses of their own.
  'apps/wayfare/index.html', 'apps/twotickets/index.html'];

/**
 * Pages that are apps, not information pages: they have their own look and scripts, and are never
 * touched by tools/chrome.mjs.
 */
export const VIEWERS = [
  // Pages the Wayfare app opens for other people (a shared journey, live location, an invite).
  'wayfare/story/index.html', 'wayfare/live/index.html', 'wayfare/share/index.html', 'wayfare/invite/index.html',
  // The page the Play reviewer's QR code opens: hands the reviewer to the app's email sign-in.
  'wayfare/review/index.html',
  // anyrate's web version: an Expo web build (source in the anyrate repo), with its own look and scripts.
  'anyrate/index.html',
  // Adukku's web version: an Expo web build (source in the Forward repo, npm run build:web).
  'adukku/index.html',
  // TwoTickets' web version at /kando: an Expo web build (source in the letterboxd-dating-app repo,
  // mobile/: npm run build:web), one copy of its page per screen, plus the Google sign-in return page.
  ...htmlPages('kando'),
];

/** The information pages: the ones in the site's own look, with the shared header and footer. */
export const infoPages = () => htmlPages().filter(p => !MOVED.includes(p) && !VIEWERS.includes(p));
