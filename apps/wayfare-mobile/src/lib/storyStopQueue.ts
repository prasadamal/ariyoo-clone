import { createJournalGate } from './journalGate';
import { neverAnswered } from './syncRules';

/**
 * Stopping a trip link that couldn't reach the server (offline, or the push failed) is kept in its
 * own small list, apart from cloud backup. With backup off no automatic sync runs, so without this
 * list the old link kept opening after the phone came back online. The list is retried whenever the
 * app is open and signed in to that account, and an entry goes only once the server confirms the old
 * link no longer opens. Pure (store and server calls are passed in) so it can be tested.
 */
const KEY = 'wayfare_story_stops_v1';
/** The list is read, changed and written back in one turn, so two changes at once can't lose one. */
const inTurn = createJournalGate();

export type StopStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type PendingStop = { userId: string; tripId: string; shareId: string };

function parse(raw: string | null): PendingStop[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (s): s is PendingStop =>
        !!s && typeof s.userId === 'string' && typeof s.tripId === 'string' && typeof s.shareId === 'string' && !!s.shareId
    );
  } catch {
    return [];
  }
}

export async function listPendingStops(store: StopStore): Promise<PendingStop[]> {
  return parse(await store.getItem(KEY).catch(() => null));
}

/** Remembers a stop to finish later. The same link is only listed once. */
export function addPendingStop(store: StopStore, stop: PendingStop) {
  return inTurn(async () => {
    const list = await listPendingStops(store);
    if (list.some(s => s.shareId === stop.shareId)) return;
    await store.setItem(KEY, JSON.stringify([...list, stop]));
  });
}

export function removePendingStop(store: StopStore, shareId: string) {
  return inTurn(async () => {
    const list = await listPendingStops(store);
    const next = list.filter(s => s.shareId !== shareId);
    if (next.length !== list.length) await store.setItem(KEY, JSON.stringify(next));
  });
}

/** True while this journey has a link that was turned off here but may still open. */
export function isStopPending(list: PendingStop[], tripId: string) {
  return list.some(s => s.tripId === tripId);
}

export type StopServer = {
  /** Turns off that one link on the server (only if the journey still has that link id). */
  turnOff(stop: PendingStop): Promise<void>;
  /** Whether the old link still opens a story. Throws when the server can't be asked. */
  stillOpens(shareId: string): Promise<boolean>;
};

/** Turns one link off. True only when the server answers that it no longer opens. Throws when it can't be asked. */
export async function finishStop(store: StopStore, stop: PendingStop, server: StopServer): Promise<boolean> {
  await server.turnOff(stop);
  if (await server.stillOpens(stop.shareId)) return false;
  await removePendingStop(store, stop.shareId);
  return true;
}

/**
 * Tries every stop waiting for this account. An entry is removed only when the server answers that
 * the link no longer opens; any error leaves it for next time. Returns how many were confirmed.
 */
export async function flushPendingStops(store: StopStore, userId: string, server: StopServer): Promise<number> {
  const mine = (await listPendingStops(store)).filter(s => s.userId === userId);
  let done = 0;
  for (const stop of mine) {
    try {
      if (await finishStop(store, stop, server)) done += 1;
    } catch (e) {
      // Offline or refused: try again next time. Without a connection the others would each wait too.
      if (neverAnswered(e as { message?: string })) break;
    }
  }
  return done;
}
