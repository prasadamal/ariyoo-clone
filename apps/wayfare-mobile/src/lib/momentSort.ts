import type { MomentMoney } from '../features/trip/MoneySheet';
import type { PhotoSource, PickedPhoto } from '../features/trip/photoPicker';
import type { HerePlace } from './herePlace';
import { fitsOneMoment, hasRoomFor, inOrder, sortIntoMoments } from './photoMoments';
import { earliestTakenAt } from './photoTime';
import type { FoundPlace } from './reverseGeocode';
import type { VoiceDraft } from './voiceNote';

/**
 * Photos being sorted into moments: what is where, until Save. Pure: unit-tested. (Kept on the phone by momentDraftStore,
 * shown by SortMoments.) Every change gives back a new sort, or the same one when nothing changed.
 */
export type SortPhoto = PickedPhoto & {
  /** Also the id it is saved under: a second try can't save it twice. */
  id: string;
};

export type SortMoment = {
  /** Also the id it is saved under. */
  id: string;
  expenseId: string;
  /** When its first photo was taken, or null when none of them says. It stays when photos come or go. */
  at: string | null;
  /** Set by hand: beats `at`. */
  when: string | null;
  photos: SortPhoto[];
  text: string;
  mood: string;
  place: FoundPlace | HerePlace | null;
  money: MomentMoney | null;
  voices: VoiceDraft[];
  /** Holds what was in the moment box before: once this one is saved, the box is empty. */
  fromBox: boolean;
};

export type MomentSort = {
  moments: SortMoment[];
  /** "Just 1 moment": everything together. The moments stay as they were, so there is a way back. */
  one: SortMoment | null;
  single: boolean;
  /** The time of a moment whose photos don't say: the journey's day, or null for now. */
  fallback: string | null;
  /** Something was changed by hand: leaving asks first. */
  touched: boolean;
  /** The camera or the photo picker is open for this moment (see latePhotos). */
  picking: { source: PhotoSource; momentId: string } | null;
};

export type NewId = () => string;

/** What was in the moment box when the photos were chosen. */
export type BoxContent = Pick<SortMoment, 'text' | 'mood' | 'place' | 'money' | 'voices'>;

export const MAX_VOICE_PER_MOMENT = 5;

export const timeOf = (m: Pick<SortMoment, 'at' | 'when'>, fallback: string | null = null): string | null => m.when ?? m.at ?? fallback;

/** By time; one without a time is now, so it comes last. */
export function byTime(moments: readonly SortMoment[], fallback: string | null = null): SortMoment[] {
  const at = (m: SortMoment) => {
    const t = timeOf(m, fallback);
    return t ? Date.parse(t) : Number.POSITIVE_INFINITY;
  };
  return [...moments].sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
}

/** The moments as they are shown, and saved. */
export const shownMoments = (s: MomentSort): SortMoment[] => (s.single && s.one ? [s.one] : byTime(s.moments, s.fallback));
export const photoCount = (s: MomentSort) => shownMoments(s).reduce((n, m) => n + m.photos.length, 0);
export const canBeOne = (s: MomentSort) => fitsOneMoment(s.moments.flatMap(m => m.photos)) && s.moments.reduce((n, m) => n + m.voices.length, 0) <= MAX_VOICE_PER_MOMENT;

/** What the journal wants of a moment: a mood or a time alone is none. Such a moment also stays when its last photo goes. */
export const canBeSaved = (m: Pick<SortMoment, 'photos' | 'text' | 'place' | 'money' | 'voices'>) =>
  Boolean(m.photos.length || m.text.trim() || m.place || m.money || m.voices.length);

const emptyMoment = (photos: SortPhoto[], newId: NewId): SortMoment => ({
  id: newId(), expenseId: newId(), at: earliestTakenAt(photos.map(p => p.takenAt)), when: null, photos, text: '', mood: '', place: null, money: null, voices: [], fromBox: false,
});

/** Photos just chosen (after those in the box already), sorted. What the box held goes with its own photos, else with the first moment. */
export function startSort(photos: readonly PickedPhoto[], input: { inBox: number; box: BoxContent; fallback: string | null }, newId: NewId): MomentSort {
  const all: (SortPhoto & { inBox?: boolean })[] = photos.map((p, i) => ({ ...p, id: newId(), ...(i < input.inBox ? { inBox: true } : null) }));
  const groups = sortIntoMoments(all);
  const holds = Math.max(0, groups.findIndex(g => g.some(p => p.inBox)));
  const boxed = input.inBox > 0 || Boolean(input.box.mood) || canBeSaved({ photos: [], ...input.box });
  const moments = groups.map((g, i) => {
    const m = emptyMoment(g.map(({ inBox: _inBox, ...p }) => p), newId);
    return boxed && i === holds ? { ...m, ...input.box, fromBox: true } : m;
  });
  return { moments, one: null, single: false, fallback: input.fallback, touched: false, picking: null };
}

/** Several moments as one: nothing written or added is lost. It takes the first one's time. */
export function together(moments: readonly SortMoment[], fallback: string | null, newId: NewId, keepId = false): SortMoment {
  const all = byTime(moments, fallback);
  const first = all[0];
  const paid = all.filter(m => m.money);
  const kinds = new Set(paid.map(m => m.money!.category));
  return {
    id: keepId ? first.id : newId(),
    expenseId: keepId ? first.expenseId : newId(),
    at: first.at,
    when: first.when,
    photos: inOrder(all.flatMap(m => m.photos)),
    text: all.map(m => m.text.trim()).filter(Boolean).join('\n'),
    mood: all.find(m => m.mood)?.mood ?? '',
    place: all.find(m => m.place)?.place ?? null,
    // One moment has one amount: of two kinds, neither is right for the sum.
    money: paid.length ? { amount: Math.round(paid.reduce((n, m) => n + m.money!.amount, 0) * 100) / 100, category: kinds.size === 1 ? paid[0].money!.category : 'other' } : null,
    voices: all.flatMap(m => m.voices),
    fromBox: all.some(m => m.fromBox),
  };
}

/** `moments` changed by hand. The one made of them earlier isn't true any more. */
const changed = (s: MomentSort, moments: SortMoment[]): MomentSort => ({ ...s, moments, one: null, touched: true });

export function showAsOne(s: MomentSort, newId: NewId): MomentSort {
  if (s.single || !canBeOne(s)) return s;
  return { ...s, single: true, one: s.one ?? together(s.moments, s.fallback, newId), touched: true };
}

/**
 * Back to the moments. What was added to the one meanwhile, and none of them has, goes to the first: a voice note must not
 * vanish because somebody looked at both ways. (Photos added there are among the moments already, see addPhotos.)
 */
export function showAsMany(s: MomentSort): MomentSort {
  const { one } = s;
  if (!s.single || !one) return s;
  const known = new Set(s.moments.flatMap(m => m.voices.map(v => v.id)));
  const fresh = one.voices.filter(v => !known.has(v.id));
  const added: Partial<SortMoment> = {
    ...(one.text.trim() && s.moments.every(m => !m.text.trim()) ? { text: one.text } : null),
    ...(one.mood && s.moments.every(m => !m.mood) ? { mood: one.mood } : null),
    ...(one.place && s.moments.every(m => !m.place) ? { place: one.place } : null),
    ...(one.money && s.moments.every(m => !m.money) ? { money: one.money } : null),
  };
  const [first] = byTime(s.moments, s.fallback);
  const moments = first ? s.moments.map(m => (m === first ? { ...m, ...added, voices: [...m.voices, ...fresh] } : m)) : s.moments;
  return { ...s, single: false, moments };
}

const homeOf = (moments: readonly SortMoment[], photoId: string) => moments.find(m => m.photos.some(p => p.id === photoId));

/** The moments without this photo. One with nothing left in it goes. */
function without(moments: readonly SortMoment[], photoId: string): SortMoment[] {
  return moments.flatMap(m => {
    if (!m.photos.some(p => p.id === photoId)) return [m];
    const left = { ...m, photos: m.photos.filter(p => p.id !== photoId) };
    return canBeSaved(left) ? [left] : [];
  });
}

/** Whether a photo may go to a moment ('new': one of its own, which a photo that is alone already has). */
export function canMove(s: MomentSort, photoId: string, to: string | 'new'): boolean {
  if (s.single) return false;
  const from = homeOf(s.moments, photoId);
  if (!from) return false;
  if (to === 'new') return from.photos.length > 1;
  const goal = s.moments.find(m => m.id === to);
  return Boolean(goal && goal !== from && hasRoomFor(goal.photos, from.photos.find(p => p.id === photoId)!));
}

export function movePhoto(s: MomentSort, photoId: string, to: string | 'new', newId: NewId): MomentSort {
  if (!canMove(s, photoId, to)) return s;
  const from = homeOf(s.moments, photoId)!;
  const photo = from.photos.find(p => p.id === photoId)!;
  if (to === 'new') {
    // A photo without a time of its own starts out with its old moment's: it was there a moment ago.
    const own = emptyMoment([photo], newId);
    return changed(s, [...without(s.moments, photoId), { ...own, at: own.at ?? from.at }]);
  }
  return changed(s, without(s.moments, photoId).map(m => (m.id === to ? { ...m, photos: inOrder([...m.photos, photo]) } : m)));
}

/** The moment before this one, when both fit into one. */
export function joinsWith(s: MomentSort, id: string): SortMoment | null {
  if (s.single) return null;
  const all = byTime(s.moments, s.fallback);
  const i = all.findIndex(m => m.id === id);
  if (i < 1) return null;
  const [a, b] = [all[i - 1], all[i]];
  return fitsOneMoment([...a.photos, ...b.photos]) && a.voices.length + b.voices.length <= MAX_VOICE_PER_MOMENT ? a : null;
}

export function joinWithPrevious(s: MomentSort, id: string, newId: NewId): MomentSort {
  const before = joinsWith(s, id);
  const m = s.moments.find(x => x.id === id);
  if (!before || !m) return s;
  return changed(s, [...s.moments.filter(x => x !== before && x !== m), together([before, m], s.fallback, newId, true)]);
}

/** A photo that isn't wanted here: it stays in the phone's gallery. */
export function leaveOut(s: MomentSort, photoId: string): MomentSort {
  if (s.single && s.one) {
    const one = without([s.one], photoId)[0] ?? null;
    return { ...s, one, single: one !== null, moments: without(s.moments, photoId), touched: true };
  }
  return changed(s, without(s.moments, photoId));
}

export function changeMoment(s: MomentSort, id: string, change: Partial<Pick<SortMoment, 'text' | 'mood' | 'place' | 'money' | 'voices' | 'when'>>): MomentSort {
  if (s.single && s.one) return s.one.id === id ? { ...s, one: { ...s.one, ...change }, touched: true } : s;
  if (!s.moments.some(m => m.id === id)) return s;
  return changed(s, s.moments.map(m => (m.id === id ? { ...m, ...change } : m)));
}

/** A voice note that just stopped: also one whose moment was joined with another meanwhile. */
export function addVoice(s: MomentSort, id: string, voice: VoiceDraft): MomentSort {
  const m = shownMoments(s).find(x => x.id === id) ?? shownMoments(s)[0];
  return m ? changeMoment(s, m.id, { voices: [...m.voices, voice] }) : s;
}

/** Photos added to the one moment, among the several too: with the stop they were taken at, else as one of their own. */
function spread(s: MomentSort, photos: readonly SortPhoto[], newId: NewId): SortMoment[] {
  return photos.reduce<SortMoment[]>((moments, p) => {
    const near = moments.find(m => p.takenAt && hasRoomFor(m.photos, p) && m.photos.length > 0 && sortIntoMoments([...m.photos, p]).length === 1);
    return near ? moments.map(m => (m === near ? { ...m, photos: inOrder([...m.photos, p]) } : m)) : [...moments, emptyMoment([p], newId)];
  }, s.moments);
}

/** More photos for one moment, as many as fit. `left`: those that didn't. */
export function addPhotos(s: MomentSort, id: string, picked: readonly PickedPhoto[], newId: NewId): { sort: MomentSort; left: number } {
  const m = shownMoments(s).find(x => x.id === id);
  if (!m) return { sort: s, left: picked.length };
  const photos = [...m.photos];
  for (const p of picked) if (hasRoomFor(photos, p)) photos.push({ ...p, id: newId() });
  const added = photos.slice(m.photos.length);
  const left = picked.length - added.length;
  if (!added.length) return { sort: s, left };
  const next = { ...m, photos: inOrder(photos) };
  return { sort: s.single ? { ...s, one: next, moments: spread(s, added, newId), touched: true } : changed(s, s.moments.map(x => (x.id === id ? next : x))), left };
}

/** Saved: it is in the journal now, and not here any more. */
export function momentSaved(s: MomentSort, id: string): MomentSort {
  if (s.single) return { ...s, moments: [], one: null, single: false };
  return { ...s, moments: s.moments.filter(m => m.id !== id), one: null };
}

// ---- Where a dragged photo is dropped. The rows lie under each other, as high as `height` says.

export type Row = { key: string; height: number };
export const momentRow = (id: string) => `moment:${id}`;
export const gapRow = (id: string) => `gap:${id}`;
export const LAST_ROW = 'gap:';

/** The rows of the page: a moment, the line between two of them, and one under the last. */
export const rowKeys = (moments: readonly SortMoment[]) => [...moments.flatMap((m, i) => (i ? [gapRow(m.id), momentRow(m.id)] : [momentRow(m.id)])), LAST_ROW];

/** The row at this height, and what a photo dropped there does (null: nothing). */
export function dropAt(s: MomentSort, photoId: string, y: number, rows: readonly Row[]): { row: string; to: string | 'new' } | null {
  let top = 0;
  for (const r of rows) {
    if (y >= top && y < top + r.height) {
      const to = r.key.startsWith('moment:') ? r.key.slice('moment:'.length) : 'new';
      return canMove(s, photoId, to) ? { row: r.key, to } : null;
    }
    top += r.height;
  }
  return null;
}

// ---- Kept on the phone.

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null);
const list = (v: unknown) => (Array.isArray(v) ? v : []);

function readMoment(v: unknown): SortMoment | null {
  if (!isObject(v) || !strOrNull(v.id) || !strOrNull(v.expenseId)) return null;
  const { money, place } = v;
  return {
    id: str(v.id),
    expenseId: str(v.expenseId),
    at: strOrNull(v.at),
    when: strOrNull(v.when),
    photos: list(v.photos).filter((p): p is SortPhoto => isObject(p) && !!strOrNull(p.uri) && !!strOrNull(p.id)),
    text: str(v.text),
    mood: str(v.mood),
    place: isObject(place) ? (place as FoundPlace) : null,
    money: isObject(money) && typeof money.amount === 'number' && Number.isFinite(money.amount) && strOrNull(money.category) ? (money as MomentMoney) : null,
    voices: list(v.voices).filter((n): n is VoiceDraft => isObject(n) && !!strOrNull(n.id) && !!strOrNull(n.uri)),
    fromBox: v.fromBox === true,
  };
}

/** What was stored, or null when there is nothing (or nothing readable) in it. */
export function parseMomentSort(raw: string | null | undefined): (MomentSort & { savedAt: number }) | null {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  const moments = list(v.moments).map(readMoment).filter((m): m is SortMoment => m !== null);
  const one = readMoment(v.one);
  if (!moments.length && !one) return null;
  const { picking } = v;
  return {
    moments,
    one,
    single: v.single === true && one !== null,
    fallback: strOrNull(v.fallback),
    touched: v.touched === true,
    picking: isObject(picking) && (picking.source === 'camera' || picking.source === 'library') && strOrNull(picking.momentId) ? { source: picking.source, momentId: str(picking.momentId) } : null,
    savedAt: typeof v.savedAt === 'number' ? v.savedAt : 0,
  };
}

export const sortFiles = (s: MomentSort) => [...s.moments, ...(s.one ? [s.one] : [])].flatMap(m => [...m.photos, ...m.voices].map(f => f.uri));

/** After Android closed the app: without the files that are gone from the phone meanwhile. Null when nothing is left. */
export function onlyWhatIsHere(s: MomentSort, here: (uri: string) => boolean): { sort: MomentSort | null; missing: number } {
  const gone = new Set(sortFiles(s).filter(uri => !here(uri)));
  if (!gone.size) return { sort: s, missing: 0 };
  const clean = (m: SortMoment): SortMoment[] => {
    const left = { ...m, photos: m.photos.filter(p => !gone.has(p.uri)), voices: m.voices.filter(v => !gone.has(v.uri)) };
    return canBeSaved(left) ? [left] : [];
  };
  const moments = s.moments.flatMap(clean);
  const one = s.one ? clean(s.one)[0] ?? null : null;
  const sort = { ...s, moments, one, single: s.single && one !== null };
  return { sort: shownMoments(sort).length ? sort : null, missing: gone.size };
}
