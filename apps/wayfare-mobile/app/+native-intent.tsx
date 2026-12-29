import { linkWasOpened } from '../src/lib/oldLink';
import { safeSystemPath } from '../src/lib/safeLink';

/** Links from outside the app: one that can't be read safely opens the home screen. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    if (initial && linkWasOpened()) return '/';
    return safeSystemPath(path);
  } catch {
    return '/';
  }
}
