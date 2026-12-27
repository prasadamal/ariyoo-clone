/**
 * Now and then Android refuses a call to the open diary: "Cannot use shared object that was already
 * released". Expo's library finds the open database by a number in a list, and reads that list without
 * waiting while something is being added to it (expo/expo#50939, repaired in Expo 58.2). It happens when
 * much is asked at once, as when a page opens. The Route page then said "No route yet" over a recorded
 * route, and a position that was just being saved would be lost. A refused call never began, so it is
 * made again here, and nothing is written twice. Tested in __tests__/refused-call.test.ts.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

/** The list is busy for far less than a millisecond; longer only when the phone puts the app aside in that moment. */
const PAUSES_MS = [0, 10, 50, 250];

async function again<T>(call: () => Promise<T>): Promise<T> {
  for (const pause of PAUSES_MS) {
    try {
      return await call();
    } catch (e) {
      const why = String((e as Error)?.message);
      // Its two texts: "… shared object that was already released" and "… to the SharedObject, because it doesn't contain valid id".
      if (!/shared ?object/i.test(why)) throw e;
      // Names only the library's function, nothing of the diary. The phone checks count these.
      console.warn(`[diary] asked again: ${why.split('\n')[0]}`);
    }
    if (pause) await new Promise(resolve => setTimeout(resolve, pause));
  }
  return call();
}

/** Opens the diary so that every call to it that Android refuses is made again. */
export async function openAskingAgain(open: () => Promise<SQLiteDatabase>): Promise<SQLiteDatabase> {
  const db = await again(open);
  const { execAsync, prepareAsync, getAllAsync, getFirstAsync } = db;
  db.execAsync = sql => again(() => execAsync.call(db, sql));
  // A write is three calls (prepare, execute, finalize), each made again by itself: a write that was done isn't done twice.
  db.prepareAsync = async sql => {
    const statement = await again(() => prepareAsync.call(db, sql));
    const { executeAsync, finalizeAsync } = statement;
    statement.executeAsync = (...values: unknown[]) => again(() => executeAsync.apply(statement, values as never)) as never;
    statement.finalizeAsync = () => again(() => finalizeAsync.call(statement));
    return statement;
  };
  // Reading can begin again as a whole.
  db.getAllAsync = (...asked: unknown[]) => again(() => getAllAsync.apply(db, asked as never)) as never;
  db.getFirstAsync = (...asked: unknown[]) => again(() => getFirstAsync.apply(db, asked as never)) as never;
  return db;
}
