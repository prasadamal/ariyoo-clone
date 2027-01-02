// Notifications for Wayfare in a browser: straight to the browser's own push service (Expo knows phones' apps only).
// On an iPhone they work for Wayfare on the Home Screen, from iOS 16.4. The same way as in TwoTickets
// (server/services/webPushService.js there).
//
// A browser hands out an address and two public keys. A message is encrypted for that browser (RFC 8291), so Apple,
// Google and Mozilla carry it without being able to read it, and signed as ours (VAPID, RFC 8292). The signing key is
// worked out one way from a secret the function already has, so there is nothing to set up. Should that secret ever
// change, browsers sign up again with the new key the next time Wayfare opens (src/lib/webPush.web.ts).
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

export type Message = { title: string; body: string };
export type Sent = { accepted: number; refused: number; errors: Record<string, number>; dead: string[] };
type Browser = { endpoint: string; publicKey: Buffer; auth: Buffer };

const PREFIX = 'webpush:';
const CONTACT = 'mailto:support@ariyoo.app';
const TIMEOUT_MS = 10_000;
const AT_ONCE = 10;
/** How long the push service keeps a message for a phone that is off. */
const KEEP_SECONDS = 24 * 60 * 60;
const SIGNED_FOR_MS = 12 * 60 * 60 * 1000;
/** Where browsers' push services are. No other address is ever called, whatever someone registered. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export const isWebPush = (token: string) => token.startsWith(PREFIX);

/** The browser's address and keys ("webpush:" and base64url JSON { e, p, a }), or null when they aren't what one gives. */
export function readBrowser(token: string): Browser | null {
  if (!isWebPush(token) || token.length > 2000 || !/^[A-Za-z0-9_-]+$/.test(token.slice(PREFIX.length))) return null;
  try {
    const { e, p, a } = JSON.parse(Buffer.from(token.slice(PREFIX.length), 'base64url').toString('utf8'));
    const url = new URL(e);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !PUSH_HOSTS.some(host => host.test(url.hostname))) return null;
    const publicKey = Buffer.from(String(p), 'base64url');
    const auth = Buffer.from(String(a), 'base64url');
    return publicKey.length === 65 && publicKey[0] === 4 && auth.length === 16 ? { endpoint: url.href, publicKey, auth } : null;
  } catch {
    return null;
  }
}

const ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
/** Our signing key pair, always the same one for the same secret. */
export function signingKeys(secret: string) {
  const bytes = Buffer.from(crypto.hkdfSync('sha256', secret, 'wayfare', 'web push signing key v1', 48));
  const scalar = (BigInt(`0x${bytes.toString('hex')}`) % (ORDER - 1n)) + 1n;
  const privateKey = Buffer.from(scalar.toString(16).padStart(64, '0'), 'hex');
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(privateKey);
  return { privateKey, publicKey: ecdh.getPublicKey() as Buffer };
}

/** RFC 8291: one record that only the browser owning these keys can read. The last argument is for tests. */
export function encryptFor(browser: Pick<Browser, 'publicKey' | 'auth'>, text: string, fixed: { salt?: Buffer; privateKey?: Buffer } = {}): Buffer {
  const ecdh = crypto.createECDH('prime256v1');
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey);
  else ecdh.generateKeys();
  const salt = fixed.salt ?? crypto.randomBytes(16);
  const sender = ecdh.getPublicKey() as Buffer;
  const shared = ecdh.computeSecret(browser.publicKey);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), browser.publicKey, sender]);
  const secret = Buffer.from(crypto.hkdfSync('sha256', shared, browser.auth, info, 32));
  const key = Buffer.from(crypto.hkdfSync('sha256', secret, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', secret, salt, 'Content-Encoding: nonce\0', 12));
  const cipher = crypto.createCipheriv('aes-128-gcm', key, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([salt, recordSize, Buffer.from([sender.length]), sender, body]);
}

/** "This is from Wayfare", for one push service. */
export async function signatureFor(audience: string, keys: ReturnType<typeof signingKeys>, now = Date.now()): Promise<string> {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: audience, exp: Math.floor((now + SIGNED_FOR_MS) / 1000), sub: CONTACT })}`;
  const { privateKey, publicKey } = keys;
  const key = await crypto.webcrypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: privateKey.toString('base64url'), x: publicKey.subarray(1, 33).toString('base64url'), y: publicKey.subarray(33).toString('base64url') },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signed = await crypto.webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(text));
  return `vapid t=${text}.${Buffer.from(signed).toString('base64url')}, k=${publicKey.toString('base64url')}`;
}

/** Sends one message to many browsers. `dead`: addresses that no longer exist, to be forgotten. */
export async function sendWebPush(tokens: string[], message: Message, secret: string): Promise<Sent> {
  const sent: Sent = { accepted: 0, refused: 0, errors: {}, dead: [] };
  if (!tokens.length) return sent;
  const refuse = (code: string) => {
    sent.refused += 1;
    sent.errors[code] = (sent.errors[code] ?? 0) + 1;
  };
  const keys = signingKeys(secret);
  // One signature for each push service: Apple asks senders not to make a new one for each message.
  const signatures = new Map<string, Promise<string>>();
  const queue = [...tokens];
  const worker = async () => {
    for (let token = queue.shift(); token !== undefined; token = queue.shift()) {
      const browser = readBrowser(token);
      if (!browser) {
        refuse('InvalidWebPush');
        sent.dead.push(token); // nothing a browser gives, so it can never work
        continue;
      }
      const { origin } = new URL(browser.endpoint);
      if (!signatures.has(origin)) signatures.set(origin, signatureFor(origin, keys));
      try {
        const response = await fetch(browser.endpoint, {
          method: 'POST',
          headers: { Authorization: await signatures.get(origin)!, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(KEEP_SECONDS), Urgency: 'normal' },
          body: new Uint8Array(encryptFor(browser, JSON.stringify(message))),
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        await response.body?.cancel();
        if (response.ok) {
          sent.accepted += 1;
          continue;
        }
        refuse(`WebPush${response.status}`);
        // Not found or gone: switched off, or the browser's data was cleared.
        if (response.status === 404 || response.status === 410) sent.dead.push(token);
      } catch {
        refuse('WebPushRequestFailed');
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, tokens.length) }, worker));
  return sent;
}
