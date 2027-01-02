import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { AppState } from 'react-native';
import { WayfareClip } from '../../modules/wayfare-clip';
import { listClipsOnPhone } from './localDb';
import { KEEP_FREE_MB, MAX_VIDEO_MB, MAX_VIDEO_MB_SHRUNK, sameClip, shrinkPlan, worthKeeping } from './videoRules';

/**
 * Clips made smaller on the phone itself (Android builds with modules/wayfare-clip), one at a time, after their moment is saved:
 * nobody waits for it, and the clip plays all the while. The smaller copy is written beside it and only takes its place, in one
 * step, once it is whole. Whatever goes wrong, the clip stays as it was.
 */
const TRIES_KEY = 'wayfare_clip_shrink_v1';
/** Android may close Wayfare halfway, or the phone's video chip be busy. A clip that fails this often is left as it is. */
const MAX_TRIES = 3;
const DONE = 99;
const MB = 1024 * 1024;

/** Only files that keep their name and kind: Android's own cameras and galleries write .mp4. */
const canShrink = (uri: string) => Boolean(WayfareClip) && /\.mp4$/i.test(uri);

/** How big a clip may be: more, where it is made smaller afterwards. */
export const clipLimitMb = (uri: string) => (canShrink(uri) ? MAX_VIDEO_MB_SHRUNK : MAX_VIDEO_MB);

let work: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let listening: { remove: () => void } | null = null;
/** Counts the times it was stopped: a run that began before the last one ends at its next step. */
let stops = 0;
/** The phone's video part never answered. Every further try would leave one more hanging, so no other until Wayfare starts again. */
let stuck = false;

/** A little later, so that the screen that just saved a moment has its rest. Asked again while it works, it looks once more after. */
export function shrinkClipsSoon(delayMs = 4000) {
  if (!WayfareClip) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const before = work ?? Promise.resolve();
    const mine: Promise<void> = before.then(shrinkClips).finally(() => {
      if (work === mine) work = null;
    });
    work = mine;
  }, delayMs);
}

/** Before the journals are removed from this phone: nothing may be written into their folder any more. */
export async function stopShrinkingClips() {
  stops += 1;
  clearTimeout(timer);
  await WayfareClip?.stop().catch(() => undefined);
  // It ends at its next step. Should the phone's video part hang, the removal doesn't wait for it for ever.
  if (work) await Promise.race([work, new Promise<void>(resolve => setTimeout(resolve, 5000))]);
  await AsyncStorage.removeItem(TRIES_KEY).catch(() => undefined);
}

/** Never throws. */
async function shrinkClips() {
  if (stuck) return;
  const run = stops;
  const stopped = () => stops !== run;
  try {
    const clips = (await listClipsOnPhone()).filter(c => canShrink(c.local_uri));
    const before = await readTries();
    // Only the clips that are still there: the list doesn't grow for ever.
    const tries = Object.fromEntries(clips.flatMap(c => (before[c.id] ? [[c.id, before[c.id]]] : [])));
    for (const clip of clips) {
      if (stopped()) return;
      if (AppState.currentState !== 'active') return onceOpenAgain();
      if ((tries[clip.id] ?? 0) >= MAX_TRIES) continue;
      // Noted before it begins: a phone that closes Wayfare over it must not do so at every start.
      tries[clip.id] = (tries[clip.id] ?? 0) + 1;
      await AsyncStorage.setItem(TRIES_KEY, JSON.stringify(tries));
      const answer = await shrinkOne(clip.id, clip.local_uri, stopped).catch(e => {
        stuck = (e as { code?: string } | null)?.code === 'ERR_CLIP_STUCK';
        return 'failed' as const;
      });
      if (stopped() || stuck) return;
      if (answer === 'failed') continue;
      // No room now: another time, and it doesn't count as a try.
      tries[clip.id] = answer === 'later' ? tries[clip.id] - 1 : DONE;
      await AsyncStorage.setItem(TRIES_KEY, JSON.stringify(tries));
    }
  } catch {
    // another time
  }
}

/** Off the screen Android may close the app at any time: it waits for the next time Wayfare is looked at. */
function onceOpenAgain() {
  listening ??= AppState.addEventListener('change', state => {
    if (state !== 'active') return;
    listening?.remove();
    listening = null;
    shrinkClipsSoon();
  });
}

async function readTries(): Promise<Record<string, number>> {
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(TRIES_KEY)) ?? '{}');
    return kept && typeof kept === 'object' ? kept : {};
  } catch {
    return {};
  }
}

const sizeOf = async (uri: string) => {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? info.size : 0;
};

async function shrinkOne(id: string, uri: string, stopped: () => boolean): Promise<'done' | 'later'> {
  const size = await sizeOf(uri);
  if (!size || !WayfareClip) return 'done';
  const look = await WayfareClip.look(uri);
  const plan = shrinkPlan(look, size);
  if (!plan) return 'done';
  const free = await FileSystem.getFreeDiskStorageAsync().catch(() => null);
  if (free != null && free < (plan.bitrate / 8) * (look.durationMs / 1000) * 1.3 + KEEP_FREE_MB * MB) return 'later';
  // In the cache: what a closed app leaves behind there is tidied away (mediaTidy.ts, mediaWipe.ts).
  const copy = `${FileSystem.cacheDirectory}Clips/${id}.mp4`;
  try {
    const smaller = await WayfareClip.shrink(uri, copy, plan.shortSide, plan.bitrate);
    if (!worthKeeping(size, smaller) || !sameClip(look, await WayfareClip.look(copy))) return 'done';
    // Deleted in the meantime, or the journals are being removed: the clip must not come back.
    if (!(await sizeOf(uri)) || stopped()) return 'done';
    await FileSystem.moveAsync({ from: copy, to: uri });
    return 'done';
  } finally {
    await FileSystem.deleteAsync(copy, { idempotent: true }).catch(() => undefined);
  }
}
