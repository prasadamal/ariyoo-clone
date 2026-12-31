import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { AppState } from 'react-native';
import { type MomentDraft } from '../../lib/momentDraft';
import { clearMomentDraft, fileStillHere, loadMomentDraft, saveMomentDraft } from '../../lib/momentDraftStore';
import { goodClips, latePhotos } from './photoPicker';

/** Journeys whose moment box is open. A second page of the same journey leaves the stored moment to the first. */
const open = new Set<string>();

const WRITE_AFTER_MS = 600;

type Kept = Omit<MomentDraft, 'savedAt' | 'attempt'>;

type Options = {
  /** What is in the moment box now (a new object only when something in it changed). */
  draft: Kept;
  empty: boolean;
  /** False while another tab of the journey shows: a stored moment comes back once the box can be seen. */
  active: boolean;
  attempt: RefObject<MomentDraft['attempt']>;
  /** Puts a stored moment back in the box. `missing`: photos and voice notes the phone no longer has. */
  onBack: (draft: MomentDraft, missing: number) => void;
  /** Why a clip that came after a restart can't be kept. */
  say: (message: string) => void;
};

/**
 * Keeps the moment being written on the phone (a moment after each change, and at once when the app
 * is left), and brings it back when the journey is opened after Android closed the app. It goes when
 * the moment is saved, emptied, or discarded by leaving the page.
 */
export function useKeptMoment(tripId: string, options: Options) {
  const latest = useRef(options);
  latest.current = options;
  // Nothing is written or removed before the stored moment has been read.
  const ready = useRef(false);
  const stored = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const keep = useCallback(
    (change?: Partial<Kept>) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!ready.current) return;
      const { draft, empty, attempt } = latest.current;
      if (!empty) {
        stored.current = true;
        void saveMomentDraft(tripId, { ...draft, ...change, attempt: attempt.current }).catch(() => undefined);
      } else if (stored.current) {
        stored.current = false;
        void clearMomentDraft(tripId).catch(() => undefined);
      }
    },
    [tripId]
  );

  const { active, draft, empty } = options;
  useEffect(() => {
    if (!active || ready.current || open.has(tripId)) return;
    open.add(tripId);
    let alive = true;
    void (async () => {
      const back = await loadMomentDraft(tripId).catch(() => null);
      if (alive && back) {
        const late = back.picking ? await goodClips(await latePhotos(back.picking, back.savedAt, back.photos.map(p => p.uri)), m => latest.current.say(m)) : [];
        const here = async <T extends { uri: string }>(files: T[]) => {
          const found = await Promise.all(files.map(f => fileStillHere(f.uri)));
          return files.filter((_, i) => found[i]);
        };
        const [photos, voices] = await Promise.all([here(back.photos), here(back.voices)]);
        if (alive && latest.current.empty) {
          const missing = back.photos.length + back.voices.length - photos.length - voices.length;
          stored.current = true;
          latest.current.onBack({ ...back, photos: [...photos, ...late], voices, picking: null }, missing);
        }
      }
      if (alive) ready.current = true;
    })();
    return () => {
      alive = false;
      if (!ready.current) open.delete(tripId);
    };
  }, [active, tripId]);

  useEffect(() => {
    if (!ready.current) return;
    // Off the screen Android lets no timer run and may end the app: what comes then (a voice note that just stopped) is kept at once.
    if (empty || AppState.currentState !== 'active') {
      keep();
      return;
    }
    timer.current = setTimeout(keep, WRITE_AFTER_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draft, empty, keep]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') keep();
    });
    return () => {
      sub.remove();
      if (!ready.current) return;
      ready.current = false;
      open.delete(tripId);
      if (timer.current) clearTimeout(timer.current);
      // The page was left on purpose: saved, or "Discard". Android taking it down in the background is not that.
      if (stored.current && AppState.currentState === 'active') void clearMomentDraft(tripId).catch(() => undefined);
    };
  }, [keep, tripId]);

  return keep;
}
