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

/** A link stopped on this phone that the server hasn't confirmed as ended yet, and since when. */
export type PendingEnd = { id: string; since: number };
/** A link ends by itself after three days at most, so after a week there is nothing left to try. */
const TRY_FOR_MS = 7 * 24 * 3600_000;

/** The kept list. The first version kept one link, as its plain id. */
export function parsePendingEnds(raw: string | null, now: number): PendingEnd[] {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return [{ id: raw, since: now }];
  }
  if (!Array.isArray(list)) return [];
  return list.filter((p): p is PendingEnd => typeof p?.id === 'string' && typeof p.since === 'number' && now - p.since < TRY_FOR_MS);
}

/** One round over the links still to end on the server; true when nothing is left to end. */
export async function retryPendingEnds(deps: {
  readPending: () => Promise<string[]>;
  clearPending: (id: string) => Promise<void>;
  expire: (id: string) => Promise<void>;
}): Promise<boolean> {
  for (const id of await deps.readPending()) {
    // One that can't be ended now (weak signal, another account's link) doesn't hold up the others.
    await deps.expire(id).then(() => deps.clearPending(id), () => undefined);
  }
  return (await deps.readPending()).length === 0;
}

/**
 * For a page that asks again every half minute: on a slow connection an older answer can come last, and would put a
 * position back after sharing had ended. Call it when asking; what it gives says whether the answer is still news.
 */
export function answersInOrder(): () => () => boolean {
  let asked = 0;
  let answered = 0;
  return () => {
    const mine = ++asked;
    return () => {
      if (mine < answered) return false;
      answered = mine;
      return true;
    };
  };
}
