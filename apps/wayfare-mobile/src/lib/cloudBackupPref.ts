/**
 * Cloud backup is a choice: a signed-in traveller's journal stays on the phone until they tap the
 * cloud on Journeys and say yes. The choice is kept per account on this phone. On a new phone (or
 * after a reinstall) an account that already has a backup starts with it on, so it comes back.
 */
const PREFIX = 'wayfare_cloud_backup_v1:';
const OWNER_KEY = 'wayfare_local_owner_v1';

/** AsyncStorage in the app; a plain map in tests. */
export type BackupStore = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };

/**
 * On or off. With no choice saved yet: on when this phone was already backing this account up
 * (before the choice existed), so an update never quietly stops someone's backups, or when the
 * account already has a journal in the cloud. The answer is then saved, so it's worked out once.
 * If the cloud can't be asked (offline), it's off for now and nothing is saved: the next launch asks again.
 */
export async function readCloudBackup(
  userId: string,
  d: { store: BackupStore; hasSyncedJournal: () => Promise<boolean>; hasCloudJournal: () => Promise<boolean> }
): Promise<boolean> {
  const { store, hasSyncedJournal, hasCloudJournal } = d;
  const saved = await store.getItem(PREFIX + userId);
  if (saved === '1') return true;
  if (saved === '0') return false;
  const owner = await store.getItem(OWNER_KEY);
  const synced = owner === userId ? await hasSyncedJournal().catch(() => false) : false;
  let on = cloudBackupDefault({ owner, syncedBefore: synced, userId });
  if (!on) {
    try {
      on = await hasCloudJournal();
    } catch {
      return false;
    }
  }
  await store.setItem(PREFIX + userId, on ? '1' : '0');
  return on;
}

export async function writeCloudBackup(userId: string, on: boolean, store: BackupStore) {
  await store.setItem(PREFIX + userId, on ? '1' : '0');
}

/** Pure: on only when this phone already holds this account's backed-up journal. */
export function cloudBackupDefault(p: { owner: string | null; syncedBefore: boolean; userId: string }): boolean {
  return p.owner === p.userId && p.syncedBefore;
}
