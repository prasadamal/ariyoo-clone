/** Last-writer-wins rule for pulls (pure). */

/**
 * Whether a pulled row replaces this phone's copy. Unsynced edits here always stay (they are pushed
 * next). A copy that is already backed up follows the cloud whenever the two differ, older or newer:
 * the cloud holds whichever phone pushed last, and following only "newer" left two phones showing
 * different words for good after an offline edit or a phone clock that was off.
 */
export function shouldApplyRemote(
  local: { sync_status: string; updated_at: string } | null,
  remoteUpdatedAt: string | null | undefined
) {
  if (!local) return true;
  if (local.sync_status === 'pending') return false;
  if (!remoteUpdatedAt) return false;
  const remote = new Date(remoteUpdatedAt).getTime();
  const mine = new Date(local.updated_at).getTime();
  if (Number.isNaN(remote)) return false;
  return Number.isNaN(mine) || remote !== mine;
}

/**
 * May a pull delete local synced rows that the cloud no longer has?
 * A non-empty result is always trustworthy. An empty one is trusted only when this same sync proved
 * the account can read its own data (a signed-out or expired session can also return "nothing"),
 * so deleting the last expense on one phone now removes it from the other phone too.
 * `complete` is false when the list can't hold everything it should (the shared journeys weren't
 * known): your own rows came back, but friends' moments didn't, and would have been removed.
 */
export function mayReconcile(remoteCount: number, accessVerified: boolean, complete = true) {
  return complete && (remoteCount > 0 || accessVerified);
}

const NO_ANSWER = /network|fetch|abort|time[d -]*out|resolve host|failed to connect|connection|end of stream|offline/i;

/**
 * The server never answered (no signal, or it took too long), as opposed to refusing one row. A
 * refusal carries the server's code. Then trying the other rows one by one is pointless, and on a
 * dead connection each try would wait its full minute.
 */
export function neverAnswered(error: { message?: string; code?: string | null } | null | undefined): boolean {
  if (!error || /^(PGRST\d+|[0-9A-Z]{5})$/.test(error.code ?? '')) return false;
  return NO_ANSWER.test(error.message ?? '');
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
