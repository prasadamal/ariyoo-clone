import { DEVICE } from './device';

/** What signing in does to journals kept on this phone without an account. Pure, for tests. */
export function guestBackupNotice(counts: { trips: number; entries: number }): string | null {
  if (counts.trips <= 0 && counts.entries <= 0) return null;
  const what =
    counts.trips > 1
      ? `The ${counts.trips} journeys on this ${DEVICE}, with their photos and voice notes,`
      : counts.trips === 1
        ? `The journey on this ${DEVICE}, with its photos and voice notes,`
        : `Your diary on this ${DEVICE}, with its photos and voice notes,`;
  return `${what} will move to this account, private to you. Tap the cloud on Journeys when you want them backed up.`;
}
