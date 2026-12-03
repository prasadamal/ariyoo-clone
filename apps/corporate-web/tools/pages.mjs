// Every HTML page of the site (relative paths), shared by the checks.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
// gangs/ is a self-contained game bundle (own scripts and CDN loads), not a site page.
const SKIP = new Set(['node_modules', 'tests', 'tools', 'assets', 'css', 'gangs']);
export function htmlPages(dir = '') {
  return readdirSync(join(root, dir)).flatMap(name => {
    const rel = dir ? `${dir}/${name}` : name;
    if (statSync(join(root, rel)).isDirectory()) return SKIP.has(name) ? [] : htmlPages(rel);
    return name.endsWith('.html') ? [rel] : [];
  });
}
/** The address a page is served at: wayfare/privacy/index.html -> /wayfare/privacy/ */
export const urlOf = page => '/' + page.replace(/index\.html$/, '');
