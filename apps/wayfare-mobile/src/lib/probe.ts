/**
 * THROWAWAY, never merged and in no app that anyone gets. While something is added to Expo's list of open
 * objects, Android refuses calls to an open database (refusedCall.ts). This counts them at every start of the
 * app, on two databases of its own: one with the library alone, one with the repair, at the same time.
 */
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { openAskingAgain } from './refusedCall';

const LANES = 4;
const EACH = 100;
const OBJECTS = 12_000;
const TABLE = 'DROP TABLE IF EXISTS t; CREATE TABLE t (n INTEGER)';

type Db = Awaited<ReturnType<typeof SQLite.openDatabaseAsync>>;

/** Readings and writes one after the other in each lane, as the app does them; what the caller is told goes into the result. */
async function work(db: Db) {
  const told = { readings: 0, readingsFailed: 0, readingsWrong: 0, writes: 0, writesFailed: 0, words: {} as Record<string, number> };
  const failed = (e: unknown) => {
    const lines = String((e as Error)?.message).split('\n');
    const words = `${lines[0]} … ${lines[lines.length - 1]}`;
    told.words[words] = (told.words[words] ?? 0) + 1;
  };
  await Promise.all(Array.from({ length: LANES }, async (_, lane) => {
    for (let i = 0; i < EACH; i++) {
      const n = lane * EACH + i;
      told.readings++;
      try {
        const row = await db.getFirstAsync<{ n: number }>('SELECT ? AS n', n);
        if (row?.n !== n) told.readingsWrong++;
      } catch (e) {
        told.readingsFailed++;
        failed(e);
      }
      told.writes++;
      try {
        await db.runAsync('INSERT INTO t (n) VALUES (?)', n);
      } catch (e) {
        told.writesFailed++;
        failed(e);
      }
    }
  }));
  return told;
}

/** What is really in the database afterwards. */
async function saved(db: Db) {
  const rows = await db.getAllAsync<{ n: number; c: number }>('SELECT n, COUNT(*) AS c FROM t GROUP BY n');
  return { rows: rows.length, missing: LANES * EACH - rows.length, double: rows.filter(r => r.c > 1).length };
}

export async function probe() {
  try {
    const began = Date.now();
    const again = await openAskingAgain(() => SQLite.openDatabaseAsync('probe-again.db'));
    await again.execAsync(TABLE);
    // The other database is made ready through the repair too, then used with the library alone.
    const ready = await openAskingAgain(() => SQLite.openDatabaseAsync('probe-alone.db', { useNewConnection: true }));
    await ready.execAsync(TABLE);
    let alone: Db | null = null;
    for (let i = 0; !alone && i < 20; i++) alone = await SQLite.openDatabaseAsync('probe-alone.db', { useNewConnection: true }).catch(() => null);
    let running = true;
    const kept: unknown[] = [];
    const strain = (async () => {
      while (running && kept.length < OBJECTS) {
        for (let k = 0; k < 40; k++) kept.push(new File('file:///probe'));
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    })();
    const [withRepair, libraryAlone] = await Promise.all([work(again), work(alone!)]);
    running = false;
    await strain;
    console.warn(`[probe] done ${JSON.stringify({ ms: Date.now() - began, objects: kept.length, alone: { ...libraryAlone, ...(await saved(ready)) }, again: { ...withRepair, ...(await saved(again)) } })}`);
  } catch (e) {
    console.warn(`[probe] done {"broke": ${JSON.stringify(String((e as Error)?.message))}}`);
  }
}
