import { useEffect, useState } from 'react';

type Shared = { wayfare?: { updated?: boolean } };

/** True once a newer version of the website is stored (public/register-sw.js says so) and only a reload is missing. */
export function useNewVersion(): boolean {
  const [ready, setReady] = useState(() => Boolean((window as Shared).wayfare?.updated));
  useEffect(() => {
    const updated = () => setReady(true);
    window.addEventListener('wayfare-updated', updated);
    return () => window.removeEventListener('wayfare-updated', updated);
  }, []);
  return ready;
}
