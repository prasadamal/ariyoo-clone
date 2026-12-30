/**
 * Photos made smaller beside the page, in a worker (public/photo-worker.js). On the page itself every large photo stops
 * everything for a moment: thirty of them, and Wayfare seems stuck. Answers null when this browser, or this photo, needs the
 * page after all; the caller then does it there.
 */
export type Smaller = { photo: Blob; tile: Blob };
type Answer = { id: number } & (Smaller | { never: boolean });

const BASE = process.env.EXPO_PUBLIC_WEB_BASE_URL ?? '';
/** No answer for this long: something is wrong with it. A large photo takes about a second on an old phone. */
const PATIENCE = 30_000;
/** Nothing more to do for this long: it goes, with the memory it holds. */
const IDLE = 10_000;

/** False once this browser has shown that it can't. */
let able = typeof Worker !== 'undefined';
let count = 0;
type Helper = { worker: Worker; busy: boolean; rest?: ReturnType<typeof setTimeout> };
const helpers: Helper[] = [];

function dismiss(helper: Helper) {
  clearTimeout(helper.rest);
  helper.worker.terminate();
  const i = helpers.indexOf(helper);
  if (i >= 0) helpers.splice(i, 1);
}

export async function shrinkBesidePage(source: Blob, edge: number, quality: number, tile: number): Promise<Smaller | null> {
  if (!able) return null;
  let helper = helpers.find(h => !h.busy);
  try {
    if (!helper) helpers.push((helper = { worker: new Worker(`${BASE}/photo-worker.js`), busy: false }));
  } catch {
    able = false;
    return null;
  }
  const mine = helper;
  mine.busy = true;
  clearTimeout(mine.rest);
  const id = ++count;
  const answer = await new Promise<Answer | null>(resolve => {
    const late = setTimeout(() => resolve(null), PATIENCE);
    const done = (value: Answer | null) => {
      clearTimeout(late);
      resolve(value);
    };
    mine.worker.onmessage = ({ data }: MessageEvent<Answer>) => data.id === id && done(data);
    // The file didn't come (offline, not kept yet), or the browser ended it.
    mine.worker.onerror = () => done(null);
    mine.worker.postMessage({ id, source, edge, quality, tile });
  });
  if (!answer || ('never' in answer && answer.never)) {
    able = false;
    dismiss(mine);
    return null;
  }
  mine.busy = false;
  mine.rest = setTimeout(() => dismiss(mine), IDLE);
  return 'photo' in answer ? { photo: answer.photo, tile: answer.tile } : null;
}
