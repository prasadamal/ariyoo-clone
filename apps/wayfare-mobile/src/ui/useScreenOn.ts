import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

/**
 * The phone's screen stays on while `on`. By itself it goes dark after about half a minute without a touch, and nobody
 * touches the phone while speaking or listening; a voice note stops recording, or playing, the moment that happens.
 */
export function useScreenOn(on: boolean, tag: string) {
  useEffect(() => {
    if (!on) return;
    void activateKeepAwakeAsync(tag).catch(() => undefined);
    return () => {
      void deactivateKeepAwake(tag).catch(() => undefined);
    };
  }, [on, tag]);
}
