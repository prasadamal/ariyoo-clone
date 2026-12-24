import { createJournalGate } from './journalGate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { revokeLiveShare, acknowledgeLivePush, movedSince, retryPendingEnd, stopLiveHere } from './liveShareLifecycle';
import { getLiveShareBaseUrl } from '../config';
import { getLiveShareState, setLiveShareState, type LiveShareState } from './locationState';
import { supabase } from './supabase';

const withLiveShareLock = createJournalGate();
const PUSH_EVERY_MS = 60_000;
/** The last position a link was sent from this phone. In memory only: positions are not written down for this. */
let lastSent: { id: string; latitude: number; longitude: number } | null = null;

/**
 * Every live-link request gives up after 20 s. On a weak signal a request can hang with no answer;
 * without a limit a background update held the lock and "Stop sharing" spun forever behind it.
 */
const REQUEST_LIMIT_MS = 20_000;
function timeLimit() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_LIMIT_MS);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}
const OFFLINE = "Couldn't reach Wayfare. Check your internet connection and try again.";

export function buildLiveShareUrls(id: string) {
  return {
    web: `${getLiveShareBaseUrl()}?id=${encodeURIComponent(id)}`,
    app: `wayfare://live/${id}`,
  };
}

/** Creates the cloud row behind a live-location link. */
async function createLiveShareLocked(params: {
  hours: number;
  label: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
}): Promise<LiveShareState> {
  if (!supabase) throw new Error('Live location needs a Wayfare account');
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new Error('Sign in to share your live location');
  const hours = Math.min(Math.max(params.hours, 0.5), 72);
  const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
  const limit = timeLimit();
  const { data, error } = await supabase
    .from('live_shares')
    .insert({
      user_id: userId,
      label: params.label,
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy_m: params.accuracy,
      expires_at: expiresAt,
    })
    .select('id, expires_at')
    .abortSignal(limit.signal)
    .single()
    .then(r => r, () => ({ data: null, error: { message: OFFLINE } }));
  limit.done();
  if (error || !data) throw new Error(limit.signal.aborted ? OFFLINE : error?.message ?? OFFLINE);
  const state: LiveShareState = {
    id: data.id,
    label: params.label,
    expiresAt: data.expires_at,
    lastPushAt: new Date().toISOString(),
  };
  await setLiveShareState(state);
  lastSent = { id: state.id, latitude: params.latitude, longitude: params.longitude };
  return state;
}

/**
 * Called from the location task; throttled so a trek does not drain data or battery.
 * minMoveM: skip a reading closer than this to the last one sent.
 */
async function pushLiveLocationLocked(loc: { latitude: number; longitude: number; accuracy: number | null }, minMoveM = 0) {
  const state = await getLiveShareState();
  if (!state || !supabase) return;
  if (state.lastPushAt && Date.now() - new Date(state.lastPushAt).getTime() < PUSH_EVERY_MS) return;
  if (!movedSince(lastSent?.id === state.id ? lastSent : null, loc, minMoveM)) return;
  const limit = timeLimit();
  const { data, error } = await supabase
    .from('live_shares')
    .update({ latitude: loc.latitude, longitude: loc.longitude, accuracy_m: loc.accuracy })
    .eq('id', state.id).select('id').abortSignal(limit.signal).maybeSingle()
    .then(r => r, () => ({ data: null, error: { message: OFFLINE } }));
  limit.done();
  if (error || !data) return;
  lastSent = { id: state.id, latitude: loc.latitude, longitude: loc.longitude };
  await acknowledgeLivePush({ read: getLiveShareState, write: setLiveShareState }, state.id, new Date().toISOString());
}

/** Marks the link ended on the server, so it shows "sharing ended" instead of a position. */
async function expireOnServer(id: string) {
  if (!supabase) throw new Error('Reconnect to Wayfare to end this live link.');
  const limit = timeLimit();
  const { data, error } = await supabase.from('live_shares')
    .update({ expires_at: new Date().toISOString() }).eq('id', id).select('id').abortSignal(limit.signal).maybeSingle()
    .then(r => r, () => ({ data: null, error: { message: OFFLINE } }));
  limit.done();
  if (error || !data) throw new Error('Could not confirm that sharing ended. Reconnect with the account that created this link and retry.');
}

/** Ends sharing now: the link shows "sharing ended" instead of a position. */
async function endLiveShareLocked() {
  await revokeLiveShare({ read: getLiveShareState, write: setLiveShareState, expire: expireOnServer });
}

// A link stopped on this phone that the server hasn't confirmed as ended yet.
const PENDING_END_KEY = 'wayfare_live_end_pending_v1';
const RETRY_EVERY_MS = 15_000;
const RETRY_FOR_MS = 30 * 60_000;
const STOP_WAIT_MS = 6_000;
const readPending = () => AsyncStorage.getItem(PENDING_END_KEY).catch(() => null);
const markPending = (id: string) => AsyncStorage.setItem(PENDING_END_KEY, id);
const clearPending = async (id: string) => {
  if ((await readPending()) === id) await AsyncStorage.removeItem(PENDING_END_KEY).catch(() => undefined);
};

let retryTimer: ReturnType<typeof setInterval> | null = null;
let retryUntil = 0;
let watchingAppState = false;

/** Retries ending a stopped link on the server: now, every 15 s for 30 min, and whenever the app comes back. */
export function keepEndingStoppedLink() {
  const tryOnce = () =>
    withLiveShareLock(() => retryPendingEnd({ readPending, clearPending, expire: expireOnServer })).then(
      done => {
        if (done && retryTimer) {
          clearInterval(retryTimer);
          retryTimer = null;
        }
      },
      () => undefined
    );
  if (!watchingAppState) {
    watchingAppState = true;
    AppState.addEventListener('change', s => {
      if (s === 'active') {
        void readPending().then(id => id && keepEndingStoppedLink());
      }
    });
  }
  retryUntil = Date.now() + RETRY_FOR_MS;
  if (!retryTimer) {
    retryTimer = setInterval(() => {
      if (Date.now() > retryUntil && retryTimer) {
        clearInterval(retryTimer);
        retryTimer = null;
        return;
      }
      void tryOnce();
    }, RETRY_EVERY_MS);
  }
  void tryOnce();
}

/**
 * "Stop sharing": stops on this phone at once (no new position is sent), then tells the server.
 * 'pending' means the link will show "ended" once the server is reached; retries run by themselves.
 */
export async function stopLiveShareHere(stopLocal: () => Promise<void>): Promise<'ended' | 'pending' | 'none'> {
  // Wait at most a few seconds for the server: the phone has already stopped; a slow answer that
  // arrives later still clears the "still to end" note, and the retries cover a lost one.
  const expireSoon = (id: string) =>
    Promise.race([
      expireOnServer(id).then(() => clearPending(id)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('slow')), STOP_WAIT_MS)),
    ]);
  const result = await withLiveShareLock(() =>
    stopLiveHere({ read: getLiveShareState, write: setLiveShareState, markPending, clearPending, stopLocal, expire: expireSoon })
  );
  if (result === 'pending') keepEndingStoppedLink();
  return result;
}

export type LiveShareView = {
  label: string | null;
  display_name: string;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  updated_at: string;
  expires_at: string;
  active: boolean;
};

/** The shared live location, or null when the link no longer exists. Throws when it couldn't be read (offline). */
export async function fetchLiveShare(id: string): Promise<LiveShareView | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_live_share', { p_id: id });
  if (error) throw new Error(error.message);
  if (!data) return null;
  return data as LiveShareView;
}

// Serialize create/push/end so a completed push cannot restore a revoked link.
export function createLiveShare(params: Parameters<typeof createLiveShareLocked>[0]) {
  return withLiveShareLock(() => createLiveShareLocked(params));
}
export function pushLiveLocation(loc: Parameters<typeof pushLiveLocationLocked>[0], minMoveM = 0) {
  return withLiveShareLock(() => pushLiveLocationLocked(loc, minMoveM));
}
export function endLiveShare() {
  return withLiveShareLock(endLiveShareLocked);
}
