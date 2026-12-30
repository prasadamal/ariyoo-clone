import type { MomentMoney } from '../features/trip/MoneySheet';
import type { PhotoSource, PickedPhoto } from '../features/trip/photoPicker';
import type { HerePlace } from './herePlace';
import { earliestTakenAt } from './photoTime';
import type { FoundPlace } from './reverseGeocode';
import type { VoiceDraft } from './voiceNote';

/**
 * The moment being written, kept on this phone as it grows. Android closes apps when it needs their
 * memory, most of all while the camera is open in front of them, and everything typed, picked or
 * recorded since the last Save used to go with them. Pure, unit-tested (stored by momentDraftStore).
 */
export type MomentDraft = {
  text: string;
  mood: string;
  photos: PickedPhoto[];
  money: MomentMoney | null;
  voices: VoiceDraft[];
  place: FoundPlace | HerePlace | null;
  usePhotoTime: boolean;
  chosenWhen: string | null;
  useNow: boolean;
  /** The place that came by itself was taken off: it stays off, also after Android closed the app. */
  noAutoPlace?: boolean;
  /** A Save that didn't finish: the next one completes that moment instead of writing a second one. */
  attempt: { entryId: string; expenseId: string | null } | null;
  /** The camera or the photo picker is open for this moment: its photo may still come (latePhotos). */
  picking: PhotoSource | null;
  savedAt: number;
};

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null);

export function emptyDraft(d: Pick<MomentDraft, 'text' | 'photos' | 'money' | 'voices' | 'place'>) {
  return !d.text.trim() && !d.photos.length && !d.money && !d.voices.length && !d.place;
}

/** What was stored, or null when there is nothing (or nothing readable) in it. */
export function parseMomentDraft(raw: string | null | undefined): MomentDraft | null {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  const { money, place, attempt } = v;
  const draft: MomentDraft = {
    text: str(v.text),
    mood: str(v.mood),
    photos: (Array.isArray(v.photos) ? v.photos : []).filter((p): p is PickedPhoto => isObject(p) && !!strOrNull(p.uri)),
    money: isObject(money) && typeof money.amount === 'number' && Number.isFinite(money.amount) && strOrNull(money.category) ? (money as MomentMoney) : null,
    voices: (Array.isArray(v.voices) ? v.voices : []).filter((n): n is VoiceDraft => isObject(n) && !!strOrNull(n.id) && !!strOrNull(n.uri)),
    place: isObject(place) ? (place as FoundPlace) : null,
    usePhotoTime: v.usePhotoTime !== false,
    chosenWhen: strOrNull(v.chosenWhen),
    useNow: v.useNow === true,
    ...(v.noAutoPlace === true ? { noAutoPlace: true } : null),
    attempt: isObject(attempt) && strOrNull(attempt.entryId) ? { entryId: str(attempt.entryId), expenseId: strOrNull(attempt.expenseId) } : null,
    picking: v.picking === 'camera' || v.picking === 'library' ? v.picking : null,
    savedAt: typeof v.savedAt === 'number' ? v.savedAt : 0,
  };
  return emptyDraft(draft) && !draft.picking ? null : draft;
}

/** Closed with Wayfare's own camera or picker open, not long ago: the person is coming back to exactly this. */
export const cameBackFromPicking = (d: { picking: unknown; savedAt: number }, now = Date.now()) => d.picking != null && now - d.savedAt < 30 * 60_000;

/**
 * A moment brought back much later still happened when it was written. Null leaves the time as it
 * is: chosen by hand, taken from a photo, or "now" for one written a moment ago.
 */
export function writtenAt(d: MomentDraft, now = Date.now()): string | null {
  if (d.chosenWhen || !d.savedAt || now - d.savedAt < 60 * 60_000) return null;
  if (d.usePhotoTime && earliestTakenAt(d.photos.map(p => p.takenAt))) return null;
  return new Date(d.savedAt).toISOString();
}

export type LeftFile = { uri: string; size: number; modifiedMs: number };

/**
 * The photo the camera was taking when Android closed Wayfare. After the restart the phone doesn't
 * always hand it over, but the camera has written it into the picker's folder: later than Wayfare
 * stepped aside for the camera, not empty (that is a camera closed without a photo), and not in the
 * moment already.
 */
export function cameraPhotoLeft(files: LeftFile[], openedAt: number, known: string[]): LeftFile | null {
  const name = (uri: string) => uri.split('/').pop();
  const have = new Set(known.map(name));
  const left = files.filter(f => f.size > 0 && f.modifiedMs >= openedAt - 2000 && !have.has(name(f.uri)));
  return left.sort((a, b) => b.modifiedMs - a.modifiedMs)[0] ?? null;
}
