#!/usr/bin/env node
// Expo's update server, as far as the test app can tell (docs.expo.dev/technical-specs/expo-updates-1). It offers the
// update (make-updates.mjs) named in the file `offer` in the results folder, to every build: a real one also checks the
// fingerprint, and here the app must refuse the wrong one by itself.
//
//   node e2e/update-server.mjs <port> <results folder> <folder with the updates>
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const [port, out, folder] = process.argv.slice(2);
const updates = path.resolve(folder);
const log = path.join(out, 'updates.jsonl');
writeFileSync(log, '');
createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const note = what => appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), what, runtime: req.headers['expo-runtime-version'], running: req.headers['expo-current-update-id'], failed: req.headers['expo-recent-failed-update-ids'] })}\n`);
  if (pathname === '/updates') {
    const offer = existsSync(path.join(out, 'offer')) ? readFileSync(path.join(out, 'offer'), 'utf8').trim() : '';
    const headers = { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' };
    note(`asked, offered ${offer || 'nothing'}`);
    if (!offer) {
      res.writeHead(204, headers);
      return res.end();
    }
    res.writeHead(200, { ...headers, 'content-type': 'application/expo+json' });
    return res.end(readFileSync(path.join(updates, `${path.basename(offer)}.json`)));
  }
  const file = path.resolve(updates, `.${decodeURIComponent(pathname.replace(/^\/updates/, ''))}`);
  if (!file.startsWith(`${updates}${path.sep}`) || !existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'content-type': 'application/octet-stream' });
  res.end(readFileSync(file), () => note(`downloaded ${pathname}`));
}).listen(Number(port), () => console.log(`offers updates on port ${port}`));
