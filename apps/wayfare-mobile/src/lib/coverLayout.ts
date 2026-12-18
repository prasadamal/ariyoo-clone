/**
 * A journey's cover: one photo or a collage of up to 5 of its photos. The same choice is the cover
 * in the app, the top of the story page and the wide link card that chats show for a trip link.
 * Kept in trips.cover_layout (JSON text on the phone, jsonb in the cloud).
 *
 * The cloud function public.story_cover (supabase/migrations/20261218090000_story_covers.sql) picks
 * the same photos for the story page; keep the two in step.
 */

export type CoverStyle = 'auto' | 'photo' | 'collage';
export type CoverLayout = { style: CoverStyle; media: string[] };

export const MAX_COLLAGE = 5;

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
  const media = Array.isArray(v.media) ? v.media.filter((m): m is string => typeof m === 'string' && m.length > 0) : [];
  return { style, media: [...new Set(media)].slice(0, MAX_COLLAGE) };
}

/** Text to keep on the phone. Always a full object, so a sync never mistakes "auto" for "not set". */
export function serializeCoverLayout(layout: CoverLayout): string {
  const clean = parseCoverLayout(layout);
  return JSON.stringify({ style: clean.style, media: clean.style === 'auto' ? [] : clean.media });
}

/** What goes to the cloud: the object, or nothing when the phone has never set one. */
export function coverLayoutToRemote(raw: string | null | undefined): CoverLayout | undefined {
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

/**
 * What the wide link card shows, as one string: when it changes, the card is made again.
 * (Title, place, dates and the photos, in order.)
 */
export function storyCardSignature(input: { title: string; place: string; ids: string[]; style: string; total: number }): string {
  return JSON.stringify([2, input.title, input.place, input.style, input.ids, input.total]);
}
