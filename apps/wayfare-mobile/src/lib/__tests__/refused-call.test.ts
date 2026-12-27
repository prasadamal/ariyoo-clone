import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openAskingAgain } from '../refusedCall';
import { android, openDatabaseAsync } from './standInSqlite';

const open = () => openDatabaseAsync('wayfare.db');
const said = console.warn;
afterEach(() => { android.refuses = () => false; console.warn = said; });

/** The phone refuses the first `times` calls of that name. */
function refuse(name: string, times: number) {
  let left = times;
  android.calls = [];
  android.refuses = call => call === name && left-- > 0;
}

/** What the app does with its diary, each once: a table, a write, a count, a transaction, two ways of reading. */
async function use(db: Awaited<ReturnType<typeof open>>) {
  await db.execAsync('CREATE TABLE places (name TEXT PRIMARY KEY, visits INTEGER)');
  await db.runAsync('INSERT INTO places VALUES (?, ?)', ['Kochi', 1]);
  await db.runAsync('UPDATE places SET visits = visits + 1');
  await db.withTransactionAsync(async () => { await db.runAsync('INSERT INTO places VALUES (?, ?)', 'Munnar', 7); });
  assert.deepEqual(await db.getAllAsync('SELECT * FROM places ORDER BY name'), [{ name: 'Kochi', visits: 2 }, { name: 'Munnar', visits: 7 }]);
  assert.deepEqual(await db.getFirstAsync('SELECT visits FROM places WHERE name = ?', ['Kochi']), { visits: 2 });
  assert.equal(await db.getFirstAsync('SELECT visits FROM places WHERE name = ?', ['Ooty']), null);
}

const CALLS = ['NativeDatabase.initAsync', 'NativeDatabase.execAsync', 'NativeDatabase.prepareAsync', 'NativeStatement.runAsync', 'NativeStatement.getColumnNamesAsync', 'NativeStatement.stepAsync', 'NativeStatement.getAllAsync', 'NativeStatement.finalizeAsync'];

for (const name of CALLS) {
  test(`a refused call doesn't lose or double anything in the diary: ${name}`, async () => {
    const lines: string[] = [];
    console.warn = (line: string) => lines.push(line);
    refuse(name, 1);
    await assert.rejects(async () => use(await open()), /already released/, 'the library by itself fails here');
    refuse(name, 3);
    await use(await openAskingAgain(open));
    assert.deepEqual(lines, Array(3).fill(`[diary] asked again: Call to function '${name}' has been rejected.`));
  });
}

test('any other error is told at once, and nothing is tried twice', async () => {
  const db = await openAskingAgain(open);
  await use(db);
  android.calls = [];
  await assert.rejects(db.runAsync('INSERT INTO places VALUES (?, ?)', ['Kochi', 1]), /UNIQUE constraint failed/);
  assert.deepEqual(android.calls, ['NativeDatabase.prepareAsync', 'NativeStatement.runAsync', 'NativeStatement.finalizeAsync']);
});

test('a diary that stays closed says so, instead of asking for ever', async () => {
  const db = await openAskingAgain(open);
  console.warn = () => undefined;
  refuse('NativeDatabase.execAsync', Infinity);
  await assert.rejects(db.execAsync('SELECT 1'), /already released/);
  assert.equal(android.calls.length, 5);
});
