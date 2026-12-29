#!/usr/bin/env node
// Serves dist-web/ at http://localhost:4174/wayfare/app/ to test the web build the way ariyoo.app (a Render static site)
// does: a file or folder as it is, and for any other address the site's not-found page (ariyoo.app/404.html), which hands
// a screen's address to Wayfare (public/open-link.js). The page Google sends people back to is served too.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const dir = new URL('../dist-web', import.meta.url).pathname;
const site = new URL('../../corporate-web', import.meta.url).pathname;
const base = (process.env.WAYFARE_WEB_BASE_URL || '/wayfare/app').replace(/\/$/, '');
const port = Number(process.env.PORT || 4174);
const notFound = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page not found · Ariyoo</title>\n<script src="${base}/open-link.js" data-not-found></script></head>\n<body><h1>We couldn't find that page.</h1></body></html>`;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm',
};
createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === base) return res.writeHead(301, { Location: `${base}/` }).end();
  const send = file => res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
  if (path === '/wayfare/google/') return send(join(site, 'wayfare/google/index.html'));
  const missing = () => res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(notFound);
  if (!path.startsWith(`${base}/`)) return missing();
  let file = normalize(join(dir, path.slice(base.length)));
  if (!file.startsWith(dir)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  // Real files that are missing (a script, an icon) stay "not found"; screen addresses get the not-found page.
  if (!existsSync(file)) return extname(path) ? res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found') : missing();
  send(file);
}).listen(port, () => console.log(`http://localhost:${port}${base}/`));
