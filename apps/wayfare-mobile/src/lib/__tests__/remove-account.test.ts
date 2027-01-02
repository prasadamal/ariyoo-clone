// What the edge function "remove-account" does once the database has said yes (supabase/functions/remove-account/remove.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { removeAccount, type Cloud } from '../../../../../supabase/functions/remove-account/remove';

const LENA = '11111111-2222-3333-4444-555555555555';
const TOM = '99999999-2222-3333-4444-555555555555';

function cloudWith(files: Record<string, string[]>, { stuck = '', refuse = '' } = {}) {
  const kept = Object.fromEntries(Object.entries(files).map(([bucket, paths]) => [bucket, new Set(paths)])) as Record<string, Set<string>>;
  const deleted: string[] = [];
  const cloud: Cloud = {
    storage: {
      from: bucket => ({
        async list(prefix, { limit, offset }) {
          if (refuse === bucket) return { data: null, error: { message: 'no' } };
          const inside = [...(kept[bucket] ?? [])].filter(path => path.startsWith(`${prefix}/`)).map(path => path.slice(prefix.length + 1));
          const items = [...new Set(inside.map(rest => rest.split('/')[0]))].sort().map(name => ({ name, id: inside.includes(name) ? name : null }));
          return { data: items.slice(offset, offset + limit), error: null };
        },
        async remove(paths) {
          assert.ok(paths.length <= 100);
          for (const path of paths) if (path !== stuck) kept[bucket]?.delete(path);
          return { error: null };
        }
      })
    },
    auth: { admin: { deleteUser: async id => (deleted.push(id), { error: null }) } }
  };
  return { cloud, kept, deleted };
}

test('every file of theirs goes, then the account; nobody else loses anything', async () => {
  const many = Array.from({ length: 1205 }, (_, i) => `${LENA}/trip/${i}.jpg`);
  const { cloud, kept, deleted } = cloudWith({
    'entry-media': [...many, `${LENA}/loose.jpg`, `${TOM}/trip/1.jpg`],
    avatars: [`${LENA}/me.jpg`, `${TOM}/me.jpg`],
    'story-cards': ['hers.jpg', 'his.jpg']
  });
  assert.deepEqual(await removeAccount(cloud, LENA, ['hers']), { files: 1207 });
  assert.deepEqual([...kept['entry-media'], ...kept.avatars, ...kept['story-cards']], [`${TOM}/trip/1.jpg`, `${TOM}/me.jpg`, 'his.jpg']);
  assert.deepEqual(deleted, [LENA]);
});

test('a file that stays, or a folder that can’t be read, keeps the account: nothing is left behind without an owner', async () => {
  for (const trouble of [{ stuck: `${LENA}/a/1.jpg` }, { refuse: 'avatars' }]) {
    const { cloud, deleted } = cloudWith({ 'entry-media': [`${LENA}/a/1.jpg`, `${LENA}/a/2.jpg`] }, trouble);
    await assert.rejects(removeAccount(cloud, LENA, []));
    assert.deepEqual(deleted, []);
  }
});

test('never a whole bucket: only a person’s own folder', async () => {
  const { cloud, kept, deleted } = cloudWith({ 'entry-media': [`${TOM}/trip/1.jpg`] });
  for (const wrong of ['', '.', '..', `${TOM}/..`, '%']) await assert.rejects(removeAccount(cloud, wrong, []), /not a person/);
  assert.deepEqual([kept['entry-media'].size, deleted.length], [1, 0]);
});
