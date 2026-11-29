/** Last-writer-wins rule for pulls (pure). */

/** Remote wins only when strictly newer and the local copy has no unsynced edits. */
export function shouldApplyRemote(
  local: { sync_status: string; updated_at: string } | null,
  remoteUpdatedAt: string | null | undefined
) {
  if (!local) return true;
  if (local.sync_status === 'pending') return false;
  if (!remoteUpdatedAt) return false;
  return new Date(remoteUpdatedAt).getTime() > new Date(local.updated_at).getTime();
}

/**
 * May a pull delete local synced rows that the cloud no longer has?
 * A non-empty result is always trustworthy. An empty one is trusted only when this same sync proved
 * the account can read its own data (a signed-out or expired session can also return "nothing"),
 * so deleting the last expense on one phone now removes it from the other phone too.
 */
export function mayReconcile(remoteCount: number, accessVerified: boolean) {
  return remoteCount > 0 || accessVerified;
}

/** How often the app checks whether something is waiting to be backed up while it is open. */
export const AUTO_SYNC_CHECK_MS = 30_000;
/** At least this long between automatic syncs (also the wait before retrying after a failure). */
export const AUTO_SYNC_MIN_GAP_MS = 60_000;

/**
 * Whether the quiet background check should start a sync now: the app is in front, nothing is
 * syncing already, something is waiting, and the last automatic sync was a while ago.
 */
export function shouldAutoSync(s: { appState: string; syncing: boolean; waiting: number; sinceLastAutoMs: number; gapMs?: number }): boolean {
  return s.appState === 'active' && !s.syncing && s.waiting > 0 && s.sinceLastAutoMs >= (s.gapMs ?? AUTO_SYNC_MIN_GAP_MS);
}

/** The longest wait between automatic retries after failures. */
export const AUTO_SYNC_MAX_GAP_MS = 10 * 60_000;

/**
 * The wait before the next automatic sync: back to a minute after a clean sync; doubled (up to 10
 * minutes) after one that failed or left errors, so a row the server keeps refusing can't make the
 * app re-download everything every minute.
 */
export function nextAutoSyncGap(previousGapMs: number, clean: boolean): number {
  if (clean) return AUTO_SYNC_MIN_GAP_MS;
  return Math.min(Math.max(previousGapMs, AUTO_SYNC_MIN_GAP_MS) * 2, AUTO_SYNC_MAX_GAP_MS);
}
