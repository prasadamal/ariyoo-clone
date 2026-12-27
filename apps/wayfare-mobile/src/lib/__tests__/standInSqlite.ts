/**
 * The phone's side of the diary's database, on Node's own SQLite. Above it runs expo-sqlite's own code.
 * It refuses calls as Android does now and then (refusedCall.ts): before they begin, and in the same words.
 */
import Module from 'node:module';
import type { StatementSync } from 'node:sqlite';

const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

/** The library looks twice whether something is open, and has a text for each look. */
const WHY = ['Cannot use shared object that was already released', "Cannot convert provided JavaScriptObject to the SharedObject, because it doesn't contain valid id"];
let refusals = 0;

/** The calls that reached the phone, and which of them it refuses. */
export const android = {
  calls: [] as string[],
  refuses: (_call: string): boolean => false,
};

function call(name: string, work: () => unknown) {
  return Promise.resolve().then(() => {
    android.calls.push(name);
    if (!android.refuses(name)) return work();
    throw new Error(`Call to function '${name}' has been rejected.\n\u2192 Caused by: The 1st argument cannot be cast to type expo.modules.sqlite.NativeDatabase (received class java.lang.Integer)\n\u2192 Caused by: ${WHY[refusals++ % WHY.length]}`);
  });
}

class NativeDatabase {
  file = new DatabaseSync(':memory:');
  initAsync = () => call('NativeDatabase.initAsync', () => undefined);
  execAsync = (sql: string) => call('NativeDatabase.execAsync', () => this.file.exec(sql));
  prepareAsync = (statement: NativeStatement, sql: string) => call('NativeDatabase.prepareAsync', () => { statement.open = this.file.prepare(sql); });
}

class NativeStatement {
  open: StatementSync | null = null;
  rows: unknown[][] = [];
  runAsync = (_db: NativeDatabase, values: Record<string, never>) => call('NativeStatement.runAsync', () => {
    const bound = Object.values(values);
    if (!this.open!.columns().length) {
      const done = this.open!.run(...bound);
      return { lastInsertRowId: Number(done.lastInsertRowid), changes: Number(done.changes), firstRowValues: [] };
    }
    this.open!.setReturnArrays(true);
    this.rows = this.open!.all(...bound) as unknown as unknown[][];
    return { lastInsertRowId: 0, changes: 0, firstRowValues: this.rows.shift() ?? [] };
  });
  getColumnNamesAsync = () => call('NativeStatement.getColumnNamesAsync', () => this.open!.columns().map(c => c.name));
  stepAsync = () => call('NativeStatement.stepAsync', () => this.rows.shift() ?? null);
  getAllAsync = () => call('NativeStatement.getAllAsync', () => this.rows.splice(0));
  finalizeAsync = () => call('NativeStatement.finalizeAsync', () => { this.open = null; });
}

const phone: Record<string, unknown> = {
  expo: { requireNativeModule: () => ({ defaultDatabaseDirectory: '/phone', ensureDatabasePathExistsAsync: async () => undefined, NativeDatabase, NativeStatement }) },
  'react-native': { Platform: { OS: 'android' } },
  './hooks': {},
};
Object.assign(globalThis, { __DEV__: false });
// Thousands of calls are refused in these tests: they aren't printed one by one.
const print = console.warn;
console.warn = (...what: unknown[]) => { if (!String(what[0]).startsWith('[diary] asked again')) print(...what); };
// Only while the library loads: every other test sees the real modules.
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const realLoad = loader._load;
loader._load = (request, ...rest) => (request in phone ? phone[request] : realLoad.call(loader, request, ...rest));
export const { openDatabaseAsync } = require('expo-sqlite') as typeof import('expo-sqlite');
loader._load = realLoad;
