// Where the diary's database lives in a browser (takes the place of expo-sqlite's own store; see metro.config.js).
//
// Expo keeps the file open in a store that only one page can hold (OPFS access handles). On an iPhone a tab left in the
// background can go to sleep while it still holds it, and then Wayfare wouldn't open in the next one. Here SQLite works
// on a copy in memory, and after every call what changed goes to IndexedDB, in one piece: all of it is kept, or none.
// SQLite's own journal file is kept the same way, so the copy on the disk is always one it can open again.
//
// Only the newest window may write. Each one that opens the diary takes the next number; a window with an older number
// is told so instead of writing over what the newer one has saved (openWindows.ts shows "open in another window").
import { MemoryVFS } from '../../node_modules/expo-sqlite/web/wa-sqlite/MemoryVFS.js';
import * as VFS from '../../node_modules/expo-sqlite/web/wa-sqlite/VFS.js';
import { applyPieces, piecesOf, touched } from './pieces';

const STORE = 'wayfare-journal';
const DELETE_ON_CLOSE = VFS.SQLITE_OPEN_DELETEONCLOSE;

const asked = request =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const done = tx =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('The browser stopped saving.'));
  });

export class NewerWindowError extends Error {
  constructor() {
    super('Wayfare is open in another window.');
    this.name = 'NewerWindowError';
  }
}

function openStore() {
  const request = indexedDB.open(STORE, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('files'); // path → size
    request.result.createObjectStore('pieces'); // [path, number] → bytes
    request.result.createObjectStore('notes'); // 'window' → the newest window's number
  };
  return asked(request);
}

/** @type {KeptVFS | null} */
let current = null;

/** Saves what the last call changed. The answer to that call waits for this (journalWorker.ts). */
export const keepChanges = () => (current ? current.keep() : Promise.resolve());

export class KeptVFS extends MemoryVFS {
  /** path → numbers of the pieces that changed */
  changed = new Map();
  /** paths whose file is new, shorter, longer or gone */
  sizes = new Set();
  kept = Promise.resolve();
  window = 0;
  store = null;

  static async create(name, module) {
    const vfs = new KeptVFS(name, module);
    await vfs.isReady();
    await vfs.load();
    current = vfs;
    return vfs;
  }

  async load() {
    this.store = await openStore();
    const tx = this.store.transaction(['files', 'pieces', 'notes'], 'readwrite');
    const notes = tx.objectStore('notes');
    const files = tx.objectStore('files');
    const pieces = tx.objectStore('pieces');
    const finished = done(tx);
    this.window = ((await asked(notes.get('window'))) ?? 0) + 1;
    notes.put(this.window, 'window');
    const [paths, sizes, keys, parts] = await Promise.all([asked(files.getAllKeys()), asked(files.getAll()), asked(pieces.getAllKeys()), asked(pieces.getAll())]);
    await finished;
    paths.forEach((pathname, i) => {
      const mine = keys.flatMap((key, k) => (key[0] === pathname ? [{ number: key[1], bytes: parts[k] }] : []));
      this.mapNameToFile.set(pathname, { pathname, flags: 0, size: sizes[i], data: applyPieces(mine, sizes[i]) });
    });
  }

  fileOf(fileId) {
    return this.mapIdToFile.get(fileId);
  }

  // A temporary file (SQLite removes it by itself) is never kept.
  keeps(file) {
    return file && !(file.flags & DELETE_ON_CLOSE) && !file.temporary;
  }

  jOpen(filename, fileId, flags, pOutFlags) {
    const known = filename ? this.mapNameToFile.has(new URL(filename, 'file://').pathname) : false;
    const code = super.jOpen(filename, fileId, flags, pOutFlags);
    const file = this.fileOf(fileId);
    if (code === VFS.SQLITE_OK && file && !known) {
      if (!filename) file.temporary = true;
      if (this.keeps(file)) this.sizes.add(file.pathname);
    }
    return code;
  }

  jWrite(fileId, pData, iOffset) {
    const file = this.fileOf(fileId);
    const before = file.size;
    const code = super.jWrite(fileId, pData, iOffset);
    if (this.keeps(file)) {
      let numbers = this.changed.get(file.pathname);
      if (!numbers) this.changed.set(file.pathname, (numbers = new Set()));
      // Writing past the end leaves a gap of zeros, which has to be kept as well.
      const from = Math.min(before, iOffset);
      for (const n of touched(from, iOffset + pData.byteLength - from)) numbers.add(n);
      if (file.size !== before) this.sizes.add(file.pathname);
    }
    return code;
  }

  jTruncate(fileId, iSize) {
    const code = super.jTruncate(fileId, iSize);
    const file = this.fileOf(fileId);
    // What lies behind the new end must not come back when the file grows again.
    new Uint8Array(file.data).fill(0, file.size);
    if (this.keeps(file)) this.sizes.add(file.pathname);
    return code;
  }

  jDelete(name, syncDir) {
    this.sizes.add(new URL(name, 'file://').pathname);
    return super.jDelete(name, syncDir);
  }

  jDeviceCharacteristics() {
    // Everything one call changed is saved together, and a file is never lengthened before its content is there.
    return VFS.SQLITE_IOCAP_SAFE_APPEND | VFS.SQLITE_IOCAP_SEQUENTIAL | VFS.SQLITE_IOCAP_UNDELETABLE_WHEN_OPEN;
  }

  /** One save after the other. A save that failed leaves its changes waiting for the next one. */
  keep() {
    const run = this.kept.catch(() => undefined).then(() => this.save());
    this.kept = run;
    return run;
  }

  async save() {
    if (!this.changed.size && !this.sizes.size) return;
    const changed = this.changed;
    const sizes = this.sizes;
    this.changed = new Map();
    this.sizes = new Set();
    // Read out now, before anything else runs: this is one moment of the database.
    const writes = [];
    for (const [pathname, numbers] of changed) {
      const file = this.mapNameToFile.get(pathname);
      if (file) for (const piece of piecesOf(file.data, file.size, numbers)) writes.push([pathname, piece]);
    }
    const lengths = [...sizes].map(pathname => [pathname, this.mapNameToFile.get(pathname)?.size]);
    try {
      const tx = this.store.transaction(['files', 'pieces', 'notes'], 'readwrite');
      const finished = done(tx);
      finished.catch(() => undefined);
      if ((await asked(tx.objectStore('notes').get('window'))) !== this.window) {
        tx.abort();
        throw new NewerWindowError();
      }
      const files = tx.objectStore('files');
      const pieces = tx.objectStore('pieces');
      for (const [pathname, size] of lengths) {
        // Pieces behind the end go; a file that is gone loses all of them. (Keys: [path, number].)
        const first = size === undefined ? 0 : touched(0, size).length;
        pieces.delete(IDBKeyRange.bound([pathname, first], [pathname, Infinity]));
        if (size === undefined) files.delete(pathname);
        else files.put(size, pathname);
      }
      for (const [pathname, piece] of writes) pieces.put(piece.bytes, [pathname, piece.number]);
      await finished;
    } catch (error) {
      for (const [pathname, numbers] of changed) this.changed.set(pathname, new Set([...numbers, ...(this.changed.get(pathname) ?? [])]));
      for (const pathname of sizes) this.sizes.add(pathname);
      throw error;
    }
  }
}

/** The name expo-sqlite's worker asks for. */
export { KeptVFS as AccessHandlePoolVFS };
