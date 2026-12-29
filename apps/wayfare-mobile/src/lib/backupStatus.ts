import { neverAnswered } from './syncRules';
import { DEVICE, KEEP_PLACE } from './device';

/**
 * One answer to "is my journal safely backed up?", shared by Settings, Home and the sign-out dialog.
 * "verified" only when the last sync finished cleanly AND we positively counted zero waiting changes.
 * An unknown count, a failed sync or no sync yet is never reported as backed up.
 * "offline": the server stopped answering and refused nothing. The app tries again by itself, so it is no alarm.
 */
export type BackupState = 'syncing' | 'error' | 'offline' | 'waiting' | 'unknown' | 'verified' | 'unverified';

export type BackupInput = {
  syncing: boolean;
  errors: string[];
  /** The last try ended because the server stopped answering (see SyncResult). */
  noAnswer?: boolean;
  /** Changes not yet uploaded; null when they couldn't be counted. */
  pending: number | null;
  lastSyncAt: string | null;
};

export function backupState(i: BackupInput): BackupState {
  if (i.syncing) return 'syncing';
  if (i.errors.length) return i.noAnswer && i.errors.every(message => neverAnswered({ message })) ? 'offline' : 'error';
  if (i.pending == null) return 'unknown';
  if (i.pending > 0) return 'waiting';
  return i.lastSyncAt ? 'verified' : 'unverified';
}

export function backupLabel(i: BackupInput): string {
  switch (backupState(i)) {
    case 'syncing': return 'Syncing…';
    case 'error': return 'Backup needs attention — try syncing again';
    case 'offline': return i.pending ? `${i.pending} change${i.pending === 1 ? '' : 's'} waiting for a connection` : `No connection · saved on this ${DEVICE}`;
    case 'unknown': return 'Backup status unknown — try syncing again';
    case 'waiting': return `${i.pending} change${i.pending === 1 ? '' : 's'} waiting to sync`;
    case 'verified': return 'Backed up';
    default: return 'Backup has not been verified yet';
  }
}

/** Text for the sign-out dialog. Only a verified backup is described as safe. */
export function signOutMessage(i: BackupInput): string {
  const state = backupState(i);
  if (state === 'verified') return 'Your journals are backed up to your account.';
  if (state === 'waiting')
    return `${i.pending} change${i.pending === 1 ? ' has' : 's have'} not synced yet. Keep your journals on this ${DEVICE}, or sync first.`;
  if (state === 'syncing') return `A backup is still running. Keep your journals on this ${DEVICE}, or wait for it to finish.`;
  return `We couldn’t confirm your journals are backed up. Keep them on this ${DEVICE}, or sync first.`;
}

/** Cover photos and video clips that are kept on this phone only (never backed up). */
export type PhoneOnly = { covers: number; clips: number };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 cover photos and 1 video clip", or null when there are none. */
export function phoneOnlyWhat(p: PhoneOnly | null | undefined): string | null {
  if (!p) return null;
  const parts = [
    p.covers > 0 ? plural(p.covers, 'cover photo', 'cover photos') : null,
    p.clips > 0 ? plural(p.clips, 'video clip', 'video clips') : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' and ') : null;
}

/** Short note for the backup line: what a new phone would not get back. */
export function phoneOnlyNote(p: PhoneOnly | null | undefined): string | null {
  const what = phoneOnlyWhat(p);
  return what ? `${what} on this ${DEVICE} only` : null;
}

/** Said before journals are removed from this phone, when some files were never backed up. */
export function phoneOnlyWarning(p: PhoneOnly | null | undefined): string | null {
  const what = phoneOnlyWhat(p);
  if (!what) return null;
  const n = (p?.covers ?? 0) + (p?.clips ?? 0);
  return `${what} ${n === 1 ? 'is' : 'are'} kept on this ${DEVICE} only and never backed up. Removing journals from this ${DEVICE} deletes ${n === 1 ? 'it' : 'them'} for good. Save ${n === 1 ? 'it' : 'them'} to your ${KEEP_PLACE} first, or keep your journals here.`;
}

export type BackupLineInput = BackupInput & {
  account: 'offline' | 'guest' | 'signedIn';
  cloudOn: boolean | null;
  phoneOnly?: PhoneOnly | null;
  /** "5 min ago" for the last successful sync, worked out by the screen (null when none yet). */
  ago: string | null;
};

/**
 * The one backup line shown on Home and in Settings, so both say the same thing: the state, when
 * the last good backup was, what is still waiting, and what stays on this phone only.
 */
export function backupLine(i: BackupLineInput): string {
  if (i.account === 'offline') return `Offline journal mode: everything stays on this ${DEVICE}`;
  if (i.account === 'guest') return `Saved on this ${DEVICE} only · sign in to back up`;
  if (i.cloudOn === false) return `Cloud backup is off · saved on this ${DEVICE} only`;
  const state = backupState(i);
  const last = i.ago ? `last backed up ${i.ago}` : null;
  let line: string;
  switch (state) {
    case 'verified':
      line = i.ago ? `Backed up ${i.ago}` : 'Backed up';
      break;
    case 'waiting':
    case 'error':
    case 'offline':
    case 'unknown':
      line = [backupLabel(i), last].filter(Boolean).join(' · ');
      break;
    default:
      line = backupLabel(i);
  }
  const note = phoneOnlyNote(i.phoneOnly);
  return note && state !== 'syncing' ? `${line} · ${note}` : line;
}
