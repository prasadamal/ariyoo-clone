import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSolver, scoreMatch } from '../src/utils/matching.js';
import { containsBlockedContent } from '../src/lib/contentFilter.js';
import { buildPush, EXPO_TOKEN, notifyUsers, PUSH_BATCH } from '../src/lib/push.js';
import { prisma } from '../src/prisma.js';

test('matching picks a topic expert, shares the load and never the asker or a blocked member', () => {
  const experts = [
    { id: 1, tags: ['goa', 'beaches'], activeSessions: 4 },
    { id: 2, tags: ['Goa'], activeSessions: 0 },
    { id: 3, tags: ['goa', 'beaches'], activeSessions: 1 },
    { id: 4, tags: ['kerala'], activeSessions: 0 },
  ];
  assert.equal(scoreMatch(['Goa', 'food'], ['goa', 'FOOD', 'x']), 2);
  // Best score first; among equal scores the less busy expert.
  assert.equal(pickSolver(experts, ['goa', 'beaches'], new Set()), 3);
  assert.equal(pickSolver(experts, ['goa'], new Set()), 2);
  assert.equal(pickSolver(experts, ['goa', 'beaches'], new Set([3])), 1);
  // Nobody knows the topic, or no topics given: the question goes to the open queue.
  assert.equal(pickSolver(experts, ['tokyo'], new Set()), null);
  assert.equal(pickSolver(experts, [], new Set()), null);
  assert.equal(pickSolver([], ['goa'], new Set()), null);
});

test('content filter catches whole blocked words, including simple disguises, and nothing else', () => {
  assert.equal(containsBlockedContent('you should kill yourself'), true);
  assert.equal(containsBlockedContent('K.Y.S'.replace(/\./g, '')), true);
  assert.equal(containsBlockedContent('n1gger'), true);
  assert.equal(containsBlockedContent('Best beaches in Goa? Any skyscraper views?'), false);
  assert.equal(containsBlockedContent('grapes and therapist recommendations'), false);
  assert.equal(containsBlockedContent(''), false);
  assert.equal(containsBlockedContent(null), false);
  process.env.CONTENT_BLOCKLIST = 'Spamword, buy followers';
  assert.equal(containsBlockedContent('please BUY   followers now'), true);
  assert.equal(containsBlockedContent('spamwords'), false);
  delete process.env.CONTENT_BLOCKLIST;
});

test('blocked words work in Malayalam and Hindi, and never block everything else in that script', () => {
  process.env.CONTENT_BLOCKLIST = 'ചീത്തവാക്ക്, गंदा शब्द, ***, ,';
  assert.equal(containsBlockedContent('ഇത് ചീത്തവാക്ക് ആണ്'), true);
  assert.equal(containsBlockedContent('यह गंदा  शब्द है'), true);
  assert.equal(containsBlockedContent('കൊച്ചിയിൽ നല്ല സദ്യ എവിടെ കിട്ടും?'), false);
  assert.equal(containsBlockedContent('गोवा में अच्छा खाना कहाँ मिलेगा?'), false);
  assert.equal(containsBlockedContent('👍👍'), false);
  assert.equal(containsBlockedContent('***'), false);
  delete process.env.CONTENT_BLOCKLIST;
  // Invisible characters inside a blocked word do not hide it.
  assert.equal(containsBlockedContent('k\u200bys'), true);
});

test('alerts for many people go out in batches Expo accepts, and one failed batch does not stop the rest', async () => {
  const before = { fetch: globalThis.fetch, disabled: process.env.PUSH_DISABLED };
  delete process.env.PUSH_DISABLED;
  const sent: string[][] = [];
  let dropped: string[] = [];
  prisma.pushToken.findMany = (async () => Array.from({ length: 250 }, (_, i) => ({ token: `ExponentPushToken[t${i}]` }))) as any;
  prisma.pushToken.deleteMany = (async ({ where }: any) => { dropped = where.token.in; return { count: 1 }; }) as any;
  globalThis.fetch = (async (_url: any, init: any) => {
    const batch = JSON.parse(init.body) as { to: string }[];
    sent.push(batch.map(m => m.to));
    if (sent.length === 1) throw new Error('offline');
    return new Response(JSON.stringify({ data: batch.map((_, i) => (sent.length === 3 && i === 4 ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' })) }));
  }) as any;
  try {
    await notifyUsers([1, 2, 2, null], 'question', 9);
  } finally {
    globalThis.fetch = before.fetch;
    if (before.disabled !== undefined) process.env.PUSH_DISABLED = before.disabled;
  }
  assert.deepEqual(sent.map(b => b.length), [PUSH_BATCH, PUSH_BATCH, 50]);
  assert.equal(new Set(sent.flat()).size, 250);
  // A phone that no longer has the app is forgotten, counted within its own batch.
  assert.deepEqual(dropped, ['ExponentPushToken[t204]']);
});

test('push payloads carry no message text and skip malformed tokens', () => {
  const good = 'ExponentPushToken[abc_DEF-123]';
  assert.ok(EXPO_TOKEN.test(good));
  const out = buildPush([good, 'not-a-token', 'https://evil.test'], 'reply', 7);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].data, { sessionId: 7, kind: 'reply' });
  assert.equal(out[0].body, 'You have a new message in Ariyoo.');
});
