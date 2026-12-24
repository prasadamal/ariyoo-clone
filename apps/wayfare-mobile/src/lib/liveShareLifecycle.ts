import { haversineM, type LatLng } from './geo';

/** A successful UI stop requires the server's acknowledgement; keep the link retryable on failure. */
export async function revokeLiveShare<T extends { id: string }>(deps: {
  read: () => Promise<T | null>;
  expire: (id: string) => Promise<void>;
  write: (state: T | null) => Promise<void>;
}) {
  const state = await deps.read();
  if (!state) return;
  await deps.expire(state.id);
  if ((await deps.read())?.id === state.id) await deps.write(null);
}

/** An old push must not resurrect an ended or replaced link. */
export async function acknowledgeLivePush<T extends { id: string; lastPushAt?: string }>(deps: {
  read: () => Promise<T | null>;
  write: (state: T) => Promise<void>;
}, id: string, at: string) {
  const current = await deps.read();
  if (current?.id === id) await deps.write({ ...current, lastPushAt: at });
}

/**
 * Whether a reading is far enough from the last one sent to be worth sending. The phone reports
 * every minute while only a live link is on, even when it lies still (that is how a link that runs
 * out is noticed), but only movement goes to the server.
 */
export function movedSince(last: LatLng | null, now: LatLng, minMoveM: number): boolean {
  return !last || minMoveM <= 0 || haversineM(last, now) >= minMoveM;
}

/**
 * "Stop sharing" stops on this phone first, whatever the network does: the link is forgotten here
 * and remembered as "still to end on the server", the phone's location service is updated (so no
 * new position is ever sent), then the server is told. If that fails (weak or just-returned signal),
 * the app keeps retrying in the background until the link shows "sharing ended".
 */
export async function stopLiveHere<T extends { id: string }>(deps: {
  read: () => Promise<T | null>;
  write: (state: T | null) => Promise<void>;
  markPending: (id: string) => Promise<void>;
  clearPending: (id: string) => Promise<void>;
  stopLocal: () => Promise<void>;
  expire: (id: string) => Promise<void>;
}): Promise<'ended' | 'pending' | 'none'> {
  const state = await deps.read();
  if (!state) return 'none';
  await deps.markPending(state.id);
  await deps.write(null);
  await deps.stopLocal();
  try {
    await deps.expire(state.id);
  } catch {
    return 'pending';
  }
  await deps.clearPending(state.id);
  return 'ended';
}

/** One retry of a link still to end on the server; true when nothing is left to end. */
export async function retryPendingEnd(deps: {
  readPending: () => Promise<string | null>;
  clearPending: (id: string) => Promise<void>;
  expire: (id: string) => Promise<void>;
}): Promise<boolean> {
  const id = await deps.readPending();
  if (!id) return true;
  try {
    await deps.expire(id);
  } catch {
    return false;
  }
  await deps.clearPending(id);
  return true;
}
