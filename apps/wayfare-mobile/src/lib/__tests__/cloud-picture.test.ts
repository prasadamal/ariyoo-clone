import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudKey, inOneQuestion, keptAddress, pictureSource } from '../cloudPicture';

const SERVER = 'https://abc.supabase.co';
const signed = (path: string, token: string) => `${SERVER}/storage/v1/object/sign/entry-media/${path}?token=${token}`;

test('the same photo is the same photo with another pass', () => {
  assert.equal(cloudKey(signed('u/t/p.jpg', 'one')), 'entry-media/u/t/p.jpg');
  assert.equal(cloudKey(signed('u/t/p.jpg', 'one')), cloudKey(signed('u/t/p.jpg', 'two')));
  assert.equal(cloudKey(keptAddress(SERVER, 'entry-media', 'u/t/p.jpg')), 'entry-media/u/t/p.jpg', 'also without a pass, for what is kept here');
  assert.equal(cloudKey('file:///data/user/0/app/files/journal/p.jpg'), null);
  assert.equal(cloudKey(null), null);
  assert.deepEqual(pictureSource('file:///p.jpg'), { uri: 'file:///p.jpg' }, 'a photo on this phone is shown as it is');
  assert.deepEqual(pictureSource(signed('u/t/p.jpg', 'one')), { uri: signed('u/t/p.jpg', 'one'), cacheKey: 'entry-media/u/t/p.jpg' });
});

test('a page with many photos asks for all their passes at once', async () => {
  const asked: [string, string[]][] = [];
  let go = () => undefined as void;
  const pass = inOneQuestion(async (bucket, paths) => {
    asked.push([bucket, paths]);
    // In another order, one unknown, one missing from the answer.
    return paths.filter(p => p !== 'lost').reverse().map(path => ({ path, signedUrl: path === 'gone' ? null : `pass:${path}`, error: path === 'gone' ? 'Object not found' : null }));
  }, f => { go = f; });
  const answers = [pass('entry-media', 'a'), pass('entry-media', 'b'), pass('entry-media', 'a'), pass('entry-media', 'gone'), pass('entry-media', 'lost'), pass('chat-media', 'c')];
  assert.deepEqual(asked, [], 'nothing before everything of this moment is together');
  go();
  assert.deepEqual(await Promise.all(answers), ['pass:a', 'pass:b', 'pass:a', null, null, 'pass:c']);
  assert.deepEqual(asked, [['entry-media', ['a', 'b', 'gone', 'lost']], ['chat-media', ['c']]]);
  // A pass runs out: asked for later, it is asked for anew.
  const later = pass('entry-media', 'a');
  go();
  assert.equal(await later, 'pass:a');
  assert.equal(asked.length, 3);
});

test('no signal: every photo hears no, none waits for ever; very many go in parts', async () => {
  let go = () => undefined as void;
  const offline = inOneQuestion(async () => { throw new Error('Network request failed'); }, f => { go = f; });
  const answers = [offline('entry-media', 'a'), offline('entry-media', 'b')];
  go();
  assert.deepEqual(await Promise.all(answers), [null, null]);
  const sizes: number[] = [];
  const many = inOneQuestion(async (_b, paths) => { sizes.push(paths.length); return paths.map(path => ({ path, signedUrl: path })); }, f => { go = f; }, 100);
  const all = Array.from({ length: 230 }, (_, i) => many('entry-media', `p${i}`));
  go();
  assert.deepEqual((await Promise.all(all)).at(-1), 'p229');
  assert.deepEqual(sizes, [100, 100, 30]);
});
