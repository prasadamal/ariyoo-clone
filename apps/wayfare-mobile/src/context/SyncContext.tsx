import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { isSupabaseConfigured } from '../config';
import { countPendingSync, countPhoneOnlyMedia, hasSyncedJournal } from '../lib/localDb';
import type { PhoneOnly } from '../lib/backupStatus';
import { readCloudBackup, writeCloudBackup } from '../lib/cloudBackupPref';
import { hasCloudJournal, syncAll, type SyncResult } from '../lib/sync';
import { flushStoryStops } from '../lib/storyStops';
import { listPendingStops } from '../lib/storyStopQueue';
import { initialSyncState, syncReducer, type SyncState } from '../lib/syncState';
import { msSince } from '../lib/phoneClock';
import { AUTO_SYNC_CHECK_MS, AUTO_SYNC_MIN_GAP_MS, nextAutoSyncGap, shouldAutoSync } from '../lib/syncRules';
import { useAuth } from './AuthContext';
import { userMessage } from '../lib/userMessage';

type Ctx = {
  phase: SyncState['phase'];
  syncing: boolean;
  lastSyncAt: string | null;
  lastErrors: string[];
  /** The last backup ended because the server stopped answering. */
  noAnswer: boolean;
  /** Changes waiting to upload; null when they couldn't be counted. */
  pending: number | null;
  /** Cover photos and video clips kept on this phone only (never backed up); null when not counted. */
  phoneOnly: PhoneOnly | null;
  syncNow: () => Promise<SyncResult | null>;
  refreshPending: () => Promise<void>;
  /**
   * Cloud backup switched on for this account on this phone. null while it's being read, or when
   * there is nothing to back up to (no account, or a build without the cloud).
   */
  cloudOn: boolean | null;
  /** Turns cloud backup on (it then syncs straight away) or off. */
  setCloudOn: (on: boolean) => Promise<void>;
};

const SyncContext = createContext<Ctx | null>(null);

const MIN_AUTO_INTERVAL_MS = 60_000;

/**
 * Once cloud backup is on, syncs on sign-in, when the app returns to the foreground and about a
 * minute after new changes; exposes status to screens. With backup off nothing leaves the phone.
 */
export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { user, ownerConflict, journalReady, refreshProfile } = useAuth();
  const account = isSupabaseConfigured && user?.id && journalReady && !ownerConflict ? user.id : null;
  // The choice for the account it was read for (a different account reads its own).
  const [choice, setChoice] = useState<{ account: string; on: boolean } | null>(null);
  const cloudOn = account && choice?.account === account ? choice.on : null;
  useEffect(() => {
    if (!account) return;
    let alive = true;
    readCloudBackup(account, { store: AsyncStorage, hasSyncedJournal, hasCloudJournal: () => hasCloudJournal(account) })
      .then(on => alive && setChoice({ account, on }))
      .catch(() => alive && setChoice({ account, on: false }));
    return () => {
      alive = false;
    };
  }, [account]);
  const setCloudOn = useCallback(
    async (on: boolean) => {
      if (!account) return;
      await writeCloudBackup(account, on, AsyncStorage);
      setChoice({ account, on });
    },
    [account]
  );
  const scope = account && cloudOn ? account : null;
  const [state, dispatch] = useReducer(syncReducer, initialSyncState(scope));
  const current = state.scope === scope ? state : initialSyncState(scope);
  const inFlight = useRef<{ scope: string; request: number; promise: Promise<SyncResult | null> } | null>(null);
  const sequence = useRef(0);
  const [pending, setPending] = useState<number | null>(null);
  const [phoneOnly, setPhoneOnly] = useState<PhoneOnly | null>(null);
  const lastAuto = useRef(0);
  // Grows after failed automatic syncs (see nextAutoSyncGap), back to a minute after a clean one.
  const autoGap = useRef(AUTO_SYNC_MIN_GAP_MS);
  // The last backup failed: tried again by itself, also when nothing new is waiting. Otherwise Home went
  // on saying "No connection" after the signal was back.
  const failed = useRef(false);

  const refreshPending = useCallback(async () => {
    setPending(await countPendingSync().catch(() => null));
    setPhoneOnly(await countPhoneOnlyMedia().catch(() => null));
  }, []);

  const syncNow = useCallback(async () => {
    if (!scope) return null;
    if (inFlight.current?.scope === scope) return inFlight.current.promise;
    const request = ++sequence.current;
    dispatch({ type: 'start', scope, request });
    const promise = (async () => {
      try {
        const result = await syncAll(scope);
        failed.current = result.errors.length > 0;
        dispatch({ type: 'finished', scope, request, result, at: new Date().toISOString() });
        if (inFlight.current?.request === request && (result.pushed.track_points || result.pushed.trips)) {
          void refreshProfile();
        }
        return result;
      } catch (e) {
        failed.current = true;
        dispatch({ type: 'failed', scope, request, error: userMessage(e, 'Sync failed') });
        return null;
      } finally {
        if (inFlight.current?.request === request) inFlight.current = null;
        void refreshPending();
      }
    })();
    inFlight.current = { scope, request, promise };
    return promise;
  }, [scope, refreshProfile, refreshPending]);

  useEffect(() => {
    inFlight.current = null;
    failed.current = false;
    dispatch({ type: 'reset', scope });
  }, [scope]);

  useEffect(() => {
    refreshPending();
    if (!scope) return;
    lastAuto.current = Date.now();
    syncNow();
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      refreshPending();
      if (msSince(lastAuto.current) < MIN_AUTO_INTERVAL_MS) return;
      lastAuto.current = Date.now();
      syncNow();
    });
    // New work is backed up within about a minute, not only when you next leave and come back.
    const timer = setInterval(() => {
      void (async () => {
        const waiting = await countPendingSync().catch(() => 0);
        if (
          !shouldAutoSync({
            appState: AppState.currentState,
            syncing: inFlight.current != null,
            waiting: waiting || (failed.current ? 1 : 0),
            sinceLastAutoMs: msSince(lastAuto.current),
            gapMs: autoGap.current,
          })
        )
          return;
        lastAuto.current = Date.now();
        const result = await syncNow();
        autoGap.current = nextAutoSyncGap(autoGap.current, !!result && result.errors.length === 0);
      })();
    }, AUTO_SYNC_CHECK_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [scope, syncNow, refreshPending]);

  // Trip links turned off while offline are finished here, with or without cloud backup: on sign-in,
  // when the app comes back to the front, and every half minute while any is still waiting.
  useEffect(() => {
    if (!account) return;
    let running = false;
    const flush = async () => {
      if (running) return;
      running = true;
      try {
        const waiting = (await listPendingStops(AsyncStorage)).some(s => s.userId === account);
        if (waiting) await flushStoryStops(account);
      } catch {
        // tried again next time
      } finally {
        running = false;
      }
    };
    void flush();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void flush();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void flush();
    }, AUTO_SYNC_CHECK_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [account]);

  return (
    <SyncContext.Provider value={{ phase: current.phase, syncing: current.phase === 'syncing', lastSyncAt: current.lastSyncAt, lastErrors: current.errors, noAnswer: current.noAnswer, pending, phoneOnly, syncNow, refreshPending, cloudOn, setCloudOn }}>
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync outside SyncProvider');
  return ctx;
}

