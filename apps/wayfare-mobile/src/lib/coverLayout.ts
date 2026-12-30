/**
 * A journey's cover: one photo or a collage of up to 5 of its photos. The same choice is the cover
 * in the app, the top of the story page and the wide link card that chats show for a trip link.
 * Kept in trips.cover_layout (JSON text on the phone, jsonb in the cloud).
 *
 * The cloud function public.story_cover (supabase/migrations/20261218090000_story_covers.sql) picks
 * the same photos for the story page; keep the two in step. (It doesn't use `focus`: what a photo
 * shows in its frame is only for the app and the pictures the app makes.)
 */

export type CoverStyle = 'auto' | 'photo' | 'collage';
/**
 * Which part of a photo shows when it doesn't fit its frame, in per cent, like CSS object-position:
 * x 0 is its left edge and 100 its right one, y 0 its top and 100 its bottom. `zoom`: drawn this much larger, once you cropped
 * it (up to MAX_ZOOM; left out for 1, the whole photo as far as its frame lets it show).
 */
export type CoverPoint = { x: number; y: number; zoom?: number };
export type CoverLayout = {
  style: CoverStyle;
  media: string[];
  /** Photos you moved in their frame, by photo id (a gallery photo: by the name of its file). */
  focus?: Record<string, CoverPoint>;
};

/**
 * Where a photo sits until you move it: nearer its top than its middle. Covers are wide and most
 * photos of people are tall, and from the middle the faces were cut off.
 */
export const PHOTO_POINT: CoverPoint = { x: 50, y: 15 };

export const MAX_COLLAGE = 5;
/** Further in, a photo of the journal's size gets too soft for a cover. */
export const MAX_ZOOM = 3;

const STYLES: CoverStyle[] = ['auto', 'photo', 'collage'];

/** The saved text (or the cloud's object) as a layout; anything unreadable is "auto". */
export function parseCoverLayout(raw: unknown): CoverLayout {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
  }
  if (!value || typeof value !== 'object') return { style: 'auto', media: [] };
  const v = value as { style?: unknown; media?: unknown };
  const style = STYLES.includes(v.style as CoverStyle) ? (v.style as CoverStyle) : 'auto';
  const all = Array.isArray(v.media) ? v.media.filter((m): m is string => typeof m === 'string' && m.length > 0) : [];
  const media = [...new Set(all)].slice(0, MAX_COLLAGE);
  const focus = parseFocus((v as { focus?: unknown }).focus);
  return { style, media, ...(focus ? { focus } : {}) };
}

/** To a tenth: zoomed in, a whole per cent is a visible jump. */
const inPerCent = (n: number) => Math.round(Math.max(0, Math.min(100, n)) * 10) / 10;
const perCent = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? inPerCent(n) : null);
/** 1 to MAX_ZOOM, to a hundredth; 1 for anything that can't be read. */
export const zoomIn = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.max(1, Math.min(MAX_ZOOM, n)) * 100) / 100 : 1);
const withZoom = (at: { x: number; y: number }, zoom: number): CoverPoint => (zoom > 1 ? { x: at.x, y: at.y, zoom } : { x: at.x, y: at.y });
/** As it is saved: [x, y], or [x, y, zoom]. An older Wayfare reads the first two. */
const asNumbers = (p: CoverPoint): [number, number] | [number, number, number] => (p.zoom && p.zoom > 1 ? [p.x, p.y, p.zoom] : [p.x, p.y]);

/** Saved as {"id": [x, y]} or {"id": [x, y, zoom]}; what can't be read is left out. */
function parseFocus(raw: unknown): Record<string, CoverPoint> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: Record<string, CoverPoint> = {};
  for (const [id, at] of Object.entries(raw as Record<string, unknown>)) {
    const pair = Array.isArray(at) ? at : at && typeof at === 'object' ? [(at as CoverPoint).x, (at as CoverPoint).y, (at as CoverPoint).zoom] : [];
    const x = perCent(pair[0]);
    const y = perCent(pair[1]);
    if (id && x != null && y != null) out[id] = withZoom({ x, y }, zoomIn(pair[2]));
  }
  return Object.keys(out).length ? out : null;
}

/** A gallery photo's name in `focus`: its file's, so another photo chosen later doesn't get its place. */
export const galleryPhotoName = (uri: string) => uri.split('/').pop() ?? uri;

/** Where a photo of this cover sits (never moved: PHOTO_POINT). */
export function pointOf(layout: CoverLayout, id: string | null | undefined): CoverPoint {
  return (id && layout.focus?.[id]) || PHOTO_POINT;
}

type Size = { width: number; height: number };

/** How much of the photo lies outside its frame, in points of the screen. */
function hidden(frame: Size, picture: Size, zoom = 1): Size {
  if (!(frame.width > 0 && frame.height > 0 && picture.width > 0 && picture.height > 0)) return { width: 0, height: 0 };
  const scale = Math.max(frame.width / picture.width, frame.height / picture.height) * zoom;
  return { width: picture.width * scale - frame.width, height: picture.height * scale - frame.height };
}

/** False while the photo fits its frame (or hasn't loaded): there is nothing to move. */
export const canMovePhoto = (frame: Size, picture: Size, zoom = 1) => {
  const out = hidden(frame, picture, zoom);
  return out.width > 1 || out.height > 1;
};

/** The photo followed a finger by dx, dy: where it sits now. It stops at its edges. */
export function movedPoint(from: CoverPoint, by: { dx: number; dy: number }, frame: Size, picture: Size): CoverPoint {
  const out = hidden(frame, picture, from.zoom);
  const along = (at: number, d: number, room: number) => (room > 1 ? inPerCent(at - (d / room) * 100) : at);
  return { ...from, x: along(from.x, by.dx, out.width), y: along(from.y, by.dy, out.height) };
}

/** Zoomed in or out: what is in the middle of the frame stays there, as far as the photo's edges allow. */
export function zoomedPoint(from: CoverPoint, to: number, frame: Size, picture: Size): CoverPoint {
  const zoom = zoomIn(to);
  const before = hidden(frame, picture, from.zoom);
  const after = hidden(frame, picture, zoom);
  const along = (at: number, side: number, was: number, is: number) => {
    if (is <= 1) return at;
    const middle = ((Math.max(0, was) * at) / 100 + side / 2) / (Math.max(0, was) + side);
    return inPerCent(((middle * (is + side) - side / 2) / is) * 100);
  };
  return withZoom({ x: along(from.x, frame.width, before.width, after.width), y: along(from.y, frame.height, before.height, after.height) }, zoom);
}

/** Where the whole photo lies, seen from the corner of its frame, and how large it is drawn. */
export function photoPlace(at: CoverPoint, frame: Size, picture: Size): Size & { left: number; top: number } {
  const out = hidden(frame, picture, at.zoom);
  return { left: (-out.width * at.x) / 100, top: (-out.height * at.y) / 100, width: out.width + frame.width, height: out.height + frame.height };
}

/** Text to keep on the phone. Always a full object, so a sync never mistakes "auto" for "not set". */
export function serializeCoverLayout(layout: CoverLayout): string {
  const clean = parseCoverLayout(layout);
  const media = clean.style === 'auto' ? [] : clean.media;
  // Only for the photos of this cover: its own ones, or the one from the gallery.
  const places = Object.entries(clean.focus ?? {}).filter(([id, p]) => (clean.style === 'auto' || media.includes(id)) && (p.x !== PHOTO_POINT.x || p.y !== PHOTO_POINT.y || p.zoom));
  const focus = Object.fromEntries(places.slice(0, clean.style === 'auto' ? 1 : MAX_COLLAGE).map(([id, p]) => [id, asNumbers(p)]));
  return JSON.stringify({ style: clean.style, media, ...(places.length ? { focus } : {}) });
}

/** The saved cover with these photos moved or cropped (by photo id), and nothing else changed. */
export function withCoverPoints(raw: string | null | undefined, moved: Record<string, CoverPoint>): string {
  const layout = parseCoverLayout(raw);
  const others = Object.entries(layout.focus ?? {}).filter(([id]) => !moved[id]);
  // A collage that lost its photos shows picked ones: those are written down, or their places would be left out.
  const media = Object.keys(moved).every(id => layout.media.includes(id)) ? layout.media : Object.keys(moved);
  return serializeCoverLayout({ ...layout, media, focus: { ...moved, ...Object.fromEntries(others) } });
}

/** What goes to the cloud: the object, or nothing when the phone has never set one. */
export function coverLayoutToRemote(raw: string | null | undefined): { style: CoverStyle; media: string[]; focus?: Record<string, [number, number] | [number, number, number]> } | undefined {
  if (raw == null || raw === '') return undefined;
  return JSON.parse(serializeCoverLayout(parseCoverLayout(raw)));
}

export type CoverPhoto = { id: string; recordedAt: string; addedAt: string };

const dayOf = (iso: string) => (iso || '').slice(0, 10);

/** The first photo of each day in date order, then the rest in order (the cloud's "picked for you"). */
export function pickedForYou(photos: CoverPhoto[]): string[] {
  const sorted = [...photos].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.addedAt.localeCompare(b.addedAt));
  const seen = new Set<string>();
  const firsts: string[] = [];
  const rest: string[] = [];
  for (const p of sorted) {
    const day = dayOf(p.recordedAt);
    if (seen.has(day)) rest.push(p.id);
    else {
      seen.add(day);
      firsts.push(p.id);
    }
  }
  return [...firsts, ...rest];
}

export type ResolvedCover = { style: 'photo' | 'collage'; ids: string[] };

/**
 * The photos a cover shows, in order. "auto" is a collage when there are 2 or more photos. Picked
 * photos that were deleted are skipped; a collage left with fewer than 2 falls back to picked for you.
 */
export function resolveCover(layout: CoverLayout, photos: CoverPhoto[]): ResolvedCover {
  const known = new Set(photos.map(p => p.id));
  const chosen = layout.media.filter(id => known.has(id));
  const auto = pickedForYou(photos);
  let ids: string[];
  if (layout.style === 'photo') ids = (chosen.length ? chosen : auto).slice(0, 1);
  else if (layout.style === 'collage') ids = (chosen.length >= 2 ? chosen : auto).slice(0, MAX_COLLAGE);
  else ids = auto.slice(0, MAX_COLLAGE);
  return { style: ids.length >= 2 ? 'collage' : 'photo', ids };
}

/** One tile of a collage, in grid units: column, row, how many columns and rows it spans. */
export type CollageCell = { col: number; row: number; colSpan: number; rowSpan: number };
export type CollageGrid = { cols: number; rows: number; cells: CollageCell[] };

/**
 * The collage layout for n photos (1 to 5), the same shapes on the story page:
 * 2 side by side; 3 one big on the left and two stacked; 4 a 2 x 2 grid; 5 one big and four small.
 */
export function collageGrid(n: number): CollageGrid {
  const count = Math.max(1, Math.min(MAX_COLLAGE, Math.floor(n)));
  const cell = (col: number, row: number, colSpan = 1, rowSpan = 1): CollageCell => ({ col, row, colSpan, rowSpan });
  switch (count) {
    case 1:
      return { cols: 1, rows: 1, cells: [cell(0, 0)] };
    case 2:
      return { cols: 2, rows: 1, cells: [cell(0, 0), cell(1, 0)] };
    case 3:
      return { cols: 3, rows: 2, cells: [cell(0, 0, 2, 2), cell(2, 0), cell(2, 1)] };
    case 4:
      return { cols: 2, rows: 2, cells: [cell(0, 0), cell(1, 0), cell(0, 1), cell(1, 1)] };
    default:
      return { cols: 4, rows: 2, cells: [cell(0, 0, 2, 2), cell(2, 0), cell(3, 0), cell(2, 1), cell(3, 1)] };
  }
}

/** The shape of each picture's frame (width by height) in a cover of this shape, in order. */
export function coverFrames(n: number, cover: Size): Size[] {
  const grid = collageGrid(n);
  return grid.cells.map(c => ({ width: (cover.width * c.colSpan) / grid.cols, height: (cover.height * c.rowSpan) / grid.rows }));
}

/**
 * What the wide link card shows, as one string: when it changes, the card is made again.
 * (Title, place, dates and the photos, in order, with where each sits in its frame.)
 */
export function storyCardSignature(input: { title: string; place: string; ids: string[]; points: CoverPoint[]; style: string; total: number }): string {
  return JSON.stringify([3, input.title, input.place, input.style, input.ids, input.points.map(asNumbers), input.total]);
}
