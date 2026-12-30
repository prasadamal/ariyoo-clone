import { galleryPhotoName, parseCoverLayout, pointOf, resolveCover, serializeCoverLayout, withCoverPoints, type CoverPhoto, type CoverPoint } from './coverLayout';
import { getDb, getTrip, setTripCover, updateTrip, type LocalEntryMedia, type LocalTrip } from './localDb';
import { resolveMediaUri } from './media';

/**
 * The picture for a journey's cover: the cover photo you chose, or else the first photo added to one
 * of its moments (usually the arrival view). Null when the journey has no photos yet (the brand colour is used instead).
 */
export async function tripCoverUri(trip: Pick<LocalTrip, 'id' | 'cover_uri'>): Promise<string | null> {
  return trip.cover_uri || (await firstPhoto(trip.id))?.uri || null;
}

/** The first photo added to one of its moments. */
async function firstPhoto(tripId: string): Promise<{ id: string; uri: string } | null> {
  const db = await getDb();
  const photos = await db.getAllAsync<LocalEntryMedia>(
    "SELECT * FROM entry_media WHERE trip_id = ? AND (mime_type IS NULL OR (mime_type NOT LIKE 'audio%' AND mime_type NOT LIKE 'video%')) ORDER BY updated_at ASC LIMIT 3",
    [tripId]
  );
  for (const photo of photos) {
    const uri = await resolveMediaUri(photo).catch(() => null);
    if (uri) return { id: photo.id, uri };
  }
  return null;
}

export type TripPhoto = LocalEntryMedia & { recorded_at: string };

/** Every photo in a journey's moments (no voice notes or videos), oldest moment first. */
export async function listTripPhotos(tripId: string): Promise<TripPhoto[]> {
  const db = await getDb();
  return db.getAllAsync<TripPhoto>(
    `SELECT m.*, e.recorded_at AS recorded_at FROM entry_media m JOIN entries e ON e.id = m.entry_id
     WHERE m.trip_id = ? AND (m.mime_type IS NULL OR (m.mime_type NOT LIKE 'audio%' AND m.mime_type NOT LIKE 'video%'))
     ORDER BY e.recorded_at ASC, m.updated_at ASC`,
    [tripId]
  );
}

export const asCoverPhotos = (photos: TripPhoto[]): CoverPhoto[] =>
  photos.map(p => ({ id: p.id, recordedAt: p.recorded_at || '', addedAt: p.updated_at || '' }));

export type CoverPictures = {
  /** 'collage' when uris has 2 or more pictures. */
  style: 'photo' | 'collage';
  /** Pictures to draw, in order (files on this phone or signed links). Empty: no photo yet. */
  uris: string[];
  /** Where each picture sits in its frame, in the same order. */
  points: CoverPoint[];
  /** The photos' ids, in the same order (empty for a photo chosen from the phone's gallery). */
  ids: string[];
  /** How many photos the journey has. */
  total: number;
};

/** Each photo's picture, in order; photos that can't be shown are skipped. */
export async function photoUris(ids: string[], photos: TripPhoto[]): Promise<{ ids: string[]; uris: string[] }> {
  const byId = new Map(photos.map(p => [p.id, p]));
  const out = { ids: [] as string[], uris: [] as string[] };
  for (const id of ids) {
    const photo = byId.get(id);
    const uri = photo ? await resolveMediaUri(photo).catch(() => null) : null;
    if (uri) {
      out.ids.push(id);
      out.uris.push(uri);
    }
  }
  return out;
}

/**
 * The cover's pictures. In the app ('app'), a journey whose cover was never chosen keeps the look it
 * always had: the gallery photo you set, or its first photo. For the shared picture and the link card
 * ('share'), a cover never chosen is a collage when there are 2 or more photos, like the story page
 * (a gallery photo you set still wins there, as it always has on the shared picture).
 */
export async function tripCoverPictures(
  trip: Pick<LocalTrip, 'id' | 'cover_uri' | 'cover_layout'>,
  use: 'app' | 'share' = 'app'
): Promise<CoverPictures> {
  const layout = parseCoverLayout(trip.cover_layout);
  if (layout.style === 'auto' && (use === 'app' || trip.cover_uri)) {
    const own = trip.cover_uri ? null : await firstPhoto(trip.id).catch(() => null);
    const uri = trip.cover_uri || own?.uri;
    const total = use === 'share' ? (await listTripPhotos(trip.id)).length : 0;
    return { style: 'photo', uris: uri ? [uri] : [], points: uri ? [pointOf(layout, own ? own.id : galleryPhotoName(uri))] : [], ids: own ? [own.id] : [], total };
  }
  const photos = await listTripPhotos(trip.id);
  const resolved = resolveCover(layout, asCoverPhotos(photos));
  const found = await photoUris(resolved.ids, photos);
  return { style: found.uris.length >= 2 ? 'collage' : 'photo', ...found, points: found.ids.map(id => pointOf(layout, id)), total: photos.length };
}

/**
 * A photo from the gallery as the journey's cover, and where it sits in its frame; null takes it off.
 * It takes the place of a photo or collage chosen from the journey's moments.
 */
export async function saveGalleryCover(tripId: string, uri: string | null, point?: CoverPoint | null) {
  await setTripCover(tripId, uri);
  await updateTrip(tripId, { cover_layout: galleryCoverLayout(uri, point) });
}

/** The cover made of the journey's own photos, also while one from the gallery takes its place. Null without any photo. */
export async function ownCoverPictures(trip: Pick<LocalTrip, 'id' | 'cover_layout'>): Promise<CoverPictures | null> {
  const pictures = await tripCoverPictures({ id: trip.id, cover_uri: null, cover_layout: trip.cover_layout }).catch(() => null);
  return pictures?.uris.length ? pictures : null;
}

/**
 * Photos of the cover moved or cropped, by photo id. Which photos it shows stays as it is: a journey whose cover was never
 * chosen keeps its first photo in the app and the collage on its shared page.
 */
export async function saveCoverPoints(tripId: string, moved: Record<string, CoverPoint>) {
  const trip = await getTrip(tripId);
  if (!trip) return;
  await updateTrip(tripId, { cover_layout: withCoverPoints(trip.cover_layout, moved) });
}

/** What is kept of it beside the photo itself. */
export function galleryCoverLayout(uri: string | null, point?: CoverPoint | null): string {
  return serializeCoverLayout({ style: 'auto', media: [], ...(uri && point ? { focus: { [galleryPhotoName(uri)]: point } } : {}) });
}
