import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * Wayfare left while a voice note records (a call, another app, the power button): the phone doesn't let it listen any
 * more, and Android may end it meanwhile. A recording that was never stopped can't be played, so all of it would be gone.
 * So `stop` ends and keeps it at once. Back in the app, `tell` hears whether that worked (nothing if there was nothing to stop).
 */
export function useLeftWhileRecording(recording: boolean, stop: () => Promise<boolean | undefined>, tell: (kept: boolean) => void) {
  const latest = useRef({ recording, stop, tell });
  latest.current = { recording, stop, tell };
  const stopping = useRef<Promise<boolean | undefined> | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background' && latest.current.recording) stopping.current ??= latest.current.stop().catch(() => false);
      if (state !== 'active' || !stopping.current) return;
      const left = stopping.current;
      stopping.current = null;
      void left.then(kept => {
        if (kept !== undefined) latest.current.tell(kept);
      });
    });
    return () => sub.remove();
  }, []);
}
