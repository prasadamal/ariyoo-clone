// A network of its own for Safari's and Firefox's engines. Once Wayfare's offline helper is at work, that engine sends a page's calls past
// Playwright's own stand-ins and out to the real servers. Here everything outside this computer goes through this proxy,
// which answers with the same stand-ins and lets nothing else out.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A certificate for this run only (openssl), for browsers told to take any. */
function certificate() {
  const dir = mkdtempSync(join(tmpdir(), 'wayfare-net-'));
  try {
    const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=stand-in', '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const toPattern = glob => new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*')}$`);

export async function makeNet() {
  const routes = [];
  /** Addresses nobody answers for. */
  const refused = new Set();

  const answer = async (req, res) => {
    const url = `https://${req.headers.host}${req.url}`;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const found = routes.find(([pattern]) => pattern.test(url));
    if (!found) {
      refused.add(url);
      return res.writeHead(502).end();
    }
    // What the stand-ins use of a Playwright route.
    await found[1]({
      request: () => ({ url: () => url, method: () => req.method, headers: () => req.headers, postDataBuffer: () => body, postDataJSON: () => (body.length ? JSON.parse(body.toString()) : null) }),
      fulfill: ({ status = 200, headers = {}, contentType, body: text = '' }) => void res.writeHead(status, { ...headers, ...(contentType ? { 'content-type': contentType } : {}) }).end(text),
      abort: () => void res.destroy(),
    });
  };
  const inside = https.createServer(certificate(), (req, res) => {
    answer(req, res).catch(() => res.destroy());
  });
  // Plain http is this computer only: the site being tested, should the browser ask for it here.
  const proxy = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://nowhere');
    if (url.hostname !== 'localhost') return void res.writeHead(502).end();
    req.pipe(http.request(url, { method: req.method, headers: req.headers }, from => {
      res.writeHead(from.statusCode, from.headers);
      from.pipe(res);
    }).on('error', () => res.destroy()));
  });
  proxy.on('connect', (_req, socket) => {
    socket.on('error', () => undefined);
    socket.write('HTTP/1.1 200 OK\r\n\r\n');
    inside.emit('connection', socket);
  });
  inside.on('tlsClientError', () => undefined);
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  proxy.unref();
  return {
    refused,
    /** As a Playwright context's: the newest one that fits answers. */
    route: async (glob, handler) => void routes.unshift([toPattern(glob), handler]),
    options: { proxy: { server: `http://127.0.0.1:${proxy.address().port}`, bypass: 'localhost' }, ignoreHTTPSErrors: true },
  };
}
