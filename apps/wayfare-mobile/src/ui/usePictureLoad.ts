import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { cloudKey } from '../lib/cloudPicture';
import { ON_WEB } from '../lib/onTheWeb';

type Load = {
  /** Still coming, and for long enough to say so: a photo on the phone is there before the eye sees a wheel. */
  waiting: boolean;
  /** It could not be loaded. It is tried again by itself when the signal or the app comes back, or another photo gets through. */
  failed: boolean;
  /** Changes with every try: goes into the picture's key. */
  attempt: number;
  onLoad: () => void;
  onError: () => void;
  tryAgain: () => void;
};

const SAY_AFTER_MS = 300;
/** Those that failed. One rests before it is tried again, and isn't asked for once for each of its neighbours that came. */
const stuck = new Set<() => void>();
const REST_MS = 2000;

/** How far a picture is. `uri`: null while even its address isn't known, '' when it has none. */
export function usePictureLoad(uri: string | null): Load {
  // All of it belongs to one address: another photo in the same place starts from the beginning.
  const [now, setNow] = useState({ uri, done: false, failed: false, slow: false, attempt: 0 });
  const mine = now.uri === uri ? now : { uri, done: false, failed: false, slow: false, attempt: 0 };
  const put = (change: Partial<typeof now>) => setNow(was => ({ ...(was.uri === uri ? was : { uri, done: false, failed: false, slow: false, attempt: 0 }), ...change }));
  const failed = uri === '' || mine.failed;
  const coming = !mine.done && !failed;
  useEffect(() => {
    if (!coming) return;
    const t = setTimeout(() => put({ slow: true }), SAY_AFTER_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coming, uri, mine.attempt]);
  const tryAgain = () => put({ failed: false, slow: false, attempt: mine.attempt + 1 });
  useEffect(() => {
    if (!failed || !uri) return;
    const again = () => put({ failed: false, slow: false, attempt: mine.attempt + 1 });
    const since = Date.now();
    let soon: ReturnType<typeof setTimeout> | null = null;
    const gotThrough = () => void (soon ??= setTimeout(again, Math.max(0, REST_MS - (Date.now() - since))));
    stuck.add(gotThrough);
    const sub = AppState.addEventListener('change', state => state === 'active' && again());
    if (ON_WEB) window.addEventListener('online', again);
    return () => {
      stuck.delete(gotThrough);
      if (soon) clearTimeout(soon);
      sub.remove();
      if (ON_WEB) window.removeEventListener('online', again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed, uri, mine.attempt]);
  return {
    waiting: coming && mine.slow,
    failed,
    attempt: mine.attempt,
    onLoad: () => {
      put({ done: true, failed: false });
      if (cloudKey(uri)) for (const other of [...stuck]) other();
    },
    onError: () => put({ failed: true }),
    tryAgain,
  };
}
