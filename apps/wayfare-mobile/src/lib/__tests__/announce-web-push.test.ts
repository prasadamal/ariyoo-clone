import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { afterEach, test } from 'node:test';
// The edge function's own code for browsers (supabase/functions/announce/webPush.ts).
import { encryptFor, readBrowser, sendWebPush, signingKeys, signatureFor } from '../../../../../supabase/functions/announce/webPush';

const b64 = (text: string) => Buffer.from(text, 'base64url');
const token = (address: object) => `webpush:${Buffer.from(JSON.stringify(address)).toString('base64url')}`;
// The browser in RFC 8291's own example (section 5 and appendix A).
const browser = { p: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', a: 'BTBZMqHH6r4Tts7J_aSIgg' };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('a message is encrypted exactly as in the example of RFC 8291', () => {
  const body = encryptFor({ publicKey: b64(browser.p), auth: b64(browser.a) }, 'When I grow up, I want to be a watermelon', {
    salt: b64('DGv6ra1nlYgDCS1FRnbzlw'),
    privateKey: b64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
  });
  assert.equal(
    body.toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  );
});

test('only the push services of real browsers are ever called', () => {
  const at = (e: string) => readBrowser(token({ e, ...browser }));
  assert.equal(at('https://web.push.apple.com/abc')?.endpoint, 'https://web.push.apple.com/abc');
  assert.ok(at('https://fcm.googleapis.com/fcm/send/abc'));
  for (const bad of ['http://web.push.apple.com/abc', 'https://web.push.apple.com.evil.test/abc', 'https://127.0.0.1/abc', 'https://web.push.apple.com:8443/abc', 'https://a:b@web.push.apple.com/abc', 'nonsense']) {
    assert.equal(at(bad), null, bad);
  }
  assert.equal(readBrowser('ExponentPushToken[abc]'), null);
  assert.equal(readBrowser(token({ e: 'https://web.push.apple.com/abc', p: 'short', a: browser.a })), null);
});

test('the signing key is the same each time, and the signature is one the browser’s push service accepts', async () => {
  const keys = signingKeys('a secret of the server');
  assert.deepEqual(signingKeys('a secret of the server').publicKey, keys.publicKey);
  assert.notDeepEqual(signingKeys('another secret').publicKey, keys.publicKey);
  const [, jwt] = /^vapid t=(\S+), k=\S+$/.exec(await signatureFor('https://web.push.apple.com', keys))!;
  const [head, claims, signature] = jwt.split('.');
  assert.equal(JSON.parse(b64(claims).toString()).aud, 'https://web.push.apple.com');
  const key = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: keys.publicKey.subarray(1, 33).toString('base64url'), y: keys.publicKey.subarray(33).toString('base64url') } });
  assert.ok(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, b64(signature)));
});

test('what each push service answers is counted, and an address that is gone is forgotten', async () => {
  const answers: Record<string, () => Promise<Response>> = {
    '/ok': async () => new Response(null, { status: 201 }),
    '/gone': async () => new Response(null, { status: 410 }),
    '/busy': async () => new Response(null, { status: 503 }),
    '/away': async () => { throw new Error('timeout'); },
  };
  globalThis.fetch = (async (url: string) => answers[new URL(url).pathname]()) as typeof fetch;
  const at = (path: string) => token({ e: `https://web.push.apple.com${path}`, ...browser });
  const sent = await sendWebPush([at('/ok'), at('/gone'), at('/busy'), at('/away'), 'webpush:nonsense'], { title: 'Hi', body: 'There' }, 'secret');
  assert.deepEqual({ ...sent, dead: sent.dead.sort() }, { accepted: 1, refused: 4, errors: { WebPush410: 1, WebPush503: 1, WebPushRequestFailed: 1, InvalidWebPush: 1 }, dead: [at('/gone'), 'webpush:nonsense'].sort() });
});
