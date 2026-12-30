// Plain rules for things shared into Wayfare from other apps (tested; no native code here).
import { VIDEO_ENABLED } from './features';
import { tripStatus } from './tripList';

export type SharedIn = {
  text?: string | null;
  webUrl?: string | null;
  meta?: { title?: string | null } | null;
  files?: { path: string; mimeType?: string | null; size?: number | null; duration?: number | null; width?: number | null; height?: number | null }[] | null;
};

export type SharedFile = NonNullable<SharedIn['files']>[number];
/** Photos and clips one moment holds, wherever they come from. */
export const MAX_PHOTOS_PER_MOMENT = 10;
/** Photos on one page of the diary. */
export const MAX_PHOTOS_PER_PAGE = 30;

/** A shared file as the phone reports it: where the other app keeps it, and the copy made of it. */
export type SharedOriginal = { contentUri?: string | null; filePath?: string | null };

const MAX_SHARED_TEXT = 5000;

/** The words to start the moment or note with: the shared text, with the page's title before a bare link. */
export function sharedText(s: SharedIn): string {
  const text = (s.text ?? '').trim();
  const title = (s.meta?.title ?? '').trim();
  const url = (s.webUrl ?? '').trim();
  let out = text || url;
  if (title && out && !out.includes(title)) out = `${title}\n${out}`;
  return out.slice(0, MAX_SHARED_TEXT);
}

/** Photos (and clips, while video is on) that came along; anything else, like PDFs, is left out. */
export function sharedMedia(s: SharedIn, videos = VIDEO_ENABLED) {
  return (s.files ?? []).filter(f => (videos ? /^(image|video)\// : /^image\//).test(f.mimeType ?? ''));
}

/** Clips that came along but can't be kept while video is on hold. */
export function heldClips(s: SharedIn, videos = VIDEO_ENABLED) {
  return videos ? 0 : (s.files ?? []).filter(f => /^video\//.test(f.mimeType ?? '')).length;
}

/** The files in the phone's report of a share. The library hands them on in this order, but without `contentUri`. */
export function sharedOriginals(report: unknown): SharedOriginal[] {
  const files = (report as { files?: unknown } | null | undefined)?.files;
  return Array.isArray(files) ? files.filter(f => f?.path || f?.contentUri) : [];
}

/**
 * The library copies every shared file into one folder, under the name it came with. So the second of two photos called
 * "image.jpg" overwrites the first, and a copy with %, # or ? in its name can't be opened by its address. For each file:
 * where to read the original again, or null when the library's copy is fine.
 */
export function originalsToReadAgain(files: SharedFile[], originals: SharedOriginal[]): (string | null)[] {
  if (originals.length !== files.length) return files.map(() => null); // not the same share
  return files.map((f, i) => {
    const { contentUri, filePath } = originals[i];
    if (!contentUri || f.path !== `file://${filePath}`) return null;
    const overwritten = files.filter(other => other.path === f.path).length > 1;
    return overwritten || /[%#?]/.test(f.path) ? contentUri : null;
  });
}

type TripLike = { id: string; title: string; status: string; starts_on: string | null; ends_on: string | null; trip_type?: string | null; updated_at?: string | null };

/**
 * Journeys to save into, most likely first: the ones you're on, then upcoming (soonest first), then
 * finished ones (most recent first). Pinned journeys lead their group. The everyday journal is last.
 */
export function shareTargets<T extends TripLike>(trips: T[], today = new Date(), pins: string[] = []): T[] {
  const rank = { ongoing: 0, upcoming: 1, completed: 2 } as const;
  const everyday = trips.filter(t => t.trip_type === 'everyday');
  const journeys = trips.filter(t => t.trip_type !== 'everyday');
  const pinned = (t: T) => (pins.includes(t.id) ? 0 : 1);
  journeys.sort((a, b) => {
    const sa = tripStatus(a, today);
    const sb = tripStatus(b, today);
    if (sa !== sb) return rank[sa] - rank[sb];
    if (pinned(a) !== pinned(b)) return pinned(a) - pinned(b);
    if (sa === 'upcoming') return (a.starts_on ?? '9999').localeCompare(b.starts_on ?? '9999');
    return (b.ends_on ?? b.starts_on ?? b.updated_at ?? '').localeCompare(a.ends_on ?? a.starts_on ?? a.updated_at ?? '');
  });
  return [...journeys, ...everyday];
}

/** A shared note added under the journey's notes, with a blank line between notes. */

/** Splits notes into plain text and web links (only http/https links are tappable). */
export function linkParts(text: string): { text: string; url?: string }[] {
  const parts: { text: string; url?: string }[] = [];
  const re = /https?:\/\/[^\s<>"']+/gi;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const url = m[0].replace(/[).,!?:;]+$/, '');
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ text: url, url });
    last = at + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/**
 * The journey a photo taken on `day` ("2026-08-14") belongs to: one whose dates include that day
 * (an open-ended one runs to today). The shortest such journey wins (a weekend inside a long
 * trip); none when no journey's dates include it. The everyday journal is never picked this way.
 */
export function journeyForDay<T extends TripLike>(trips: T[], day: string | null, today: string): T | null {
  if (!day) return null;
  const span = (t: T) => {
    const end = t.ends_on ?? (today > (t.starts_on ?? '') ? today : (t.starts_on as string));
    return { start: t.starts_on as string, end };
  };
  const hits = trips
    .filter(t => t.trip_type !== 'everyday' && t.starts_on)
    .filter(t => {
      const { start, end } = span(t);
      return start <= day && day <= end;
    })
    .sort((a, b) => {
      const sa = span(a);
      const sb = span(b);
      return Date.parse(sa.end) - Date.parse(sa.start) - (Date.parse(sb.end) - Date.parse(sb.start));
    });
  return hits[0] ?? null;
}
