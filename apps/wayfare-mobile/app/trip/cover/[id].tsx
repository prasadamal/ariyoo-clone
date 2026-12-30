import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Button, SegmentedButtons, Text } from 'react-native-paper';
import { useAuth } from '../../../src/context/AuthContext';
import { useToast } from '../../../src/context/ToastContext';
import { COVER_HEIGHT } from '../../../src/features/trip/CoverPicker';
import { pickPhotos } from '../../../src/features/trip/photoPicker';
import { useStoryCardMaker } from '../../../src/features/trip/useStoryCardMaker';
import { goBackOrJourney } from '../../../src/lib/goBack';
import { canEditTrip } from '../../../src/lib/crewRules';
import { coverFrames, galleryPhotoName, MAX_COLLAGE, parseCoverLayout, PHOTO_POINT, resolveCover, serializeCoverLayout, type CoverPoint } from '../../../src/lib/coverLayout';
import { formatDateRange } from '../../../src/lib/format';
import { getTrip, setTripCover, updateTrip, type LocalTrip } from '../../../src/lib/localDb';
import { persistCoverPhoto } from '../../../src/lib/media';
import { pushTripNow } from '../../../src/lib/sync';
import { asCoverPhotos, listTripPhotos, photoUris, saveGalleryCover, tripCoverUri, type TripPhoto } from '../../../src/lib/tripCover';
import { userMessage } from '../../../src/lib/userMessage';
import { useAppTheme } from '../../../src/theme';
import { coverArtFor } from '../../../src/ui/coverArt';
import { Icon } from '../../../src/ui/Icon';
import { JourneyGone } from '../../../src/ui/JourneyGone';
import { MediaThumb } from '../../../src/ui/MediaThumb';
import { PhotoCrop } from '../../../src/ui/PhotoCrop';
import { Screen } from '../../../src/ui/Screen';
import { StoryCard } from '../../../src/ui/StoryCard';
import { TripCover } from '../../../src/ui/TripCover';
import { useDiscardGuard } from '../../../src/ui/useDiscardGuard';
import { DEVICE } from '../../../src/lib/device';
import { usePageDimensions } from '../../../src/lib/pageWidth';

/** The photo from the phone's gallery (kept on this phone only), shown first in the grid. */
const GALLERY = 'gallery';

/**
 * A journey's cover: one of its photos, or a collage of up to 5. The same cover shows on the
 * journey's card and page, on the recap picture, on the trip link's page and on the link card that
 * chats show. A photo from the phone's gallery still works as before (on this phone and the recap).
 * Dragging a photo in the picture on top chooses which part of it shows, so nobody's face is cut off.
 */
export default function TripCoverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = String(id);
  const { colors } = useAppTheme();
  const { width } = usePageDimensions();
  const { user, offlineMode } = useAuth();
  const toast = useToast();
  const { maker, makeCard } = useStoryCardMaker();
  const [trip, setTrip] = useState<LocalTrip | null | undefined>(undefined);
  const [photos, setPhotos] = useState<{ id: string; uri: string }[]>([]);
  const [list, setList] = useState<TripPhoto[]>([]);
  const [gallery, setGallery] = useState<string | null>(null);
  const [style, setStyle] = useState<'photo' | 'collage'>('photo');
  // Photo ids in the order tapped; GALLERY for the gallery photo.
  const [picked, setPicked] = useState<string[]>([]);
  // Where each photo sits in its frame, by the same ids; one never moved isn't in here.
  const [points, setPoints] = useState<Record<string, CoverPoint>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [adding, setAdding] = useState(false);
  const leave = useDiscardGuard(dirty && !saving);

  useEffect(() => {
    (async () => {
      const t = await getTrip(tripId);
      setTrip(t);
      if (!t) return;
      const list = await listTripPhotos(t.id);
      const found = await photoUris(list.map(p => p.id), list, true);
      setList(list.filter(p => found.ids.includes(p.id)));
      setPhotos(found.ids.map((photoId, i) => ({ id: photoId, uri: found.uris[i] })));
      setGallery(t.cover_uri ?? null);
      const layout = parseCoverLayout(t.cover_layout);
      const ofGallery = t.cover_uri ? layout.focus?.[galleryPhotoName(t.cover_uri)] : undefined;
      setPoints({ ...layout.focus, ...(ofGallery ? { [GALLERY]: ofGallery } : {}) });
      if (layout.style === 'auto') {
        // Never chosen: what the journey shows today (the gallery photo, or its first photo).
        setStyle('photo');
        const first = t.cover_uri ? null : await tripCoverUri(t).catch(() => null);
        const firstId = first ? found.ids[found.uris.indexOf(first)] : undefined;
        setPicked(t.cover_uri ? [GALLERY] : firstId ? [firstId] : found.ids.slice(0, 1));
      } else {
        const resolved = resolveCover(layout, asCoverPhotos(list));
        setStyle(resolved.style);
        setPicked(resolved.ids);
      }
    })().catch(() => setTrip(null));
  }, [tripId]);

  const uriOf = useMemo(() => {
    const map = new Map(photos.map(p => [p.id, p.uri]));
    if (gallery) map.set(GALLERY, gallery);
    return map;
  }, [photos, gallery]);
  const shownIds = (style === 'photo' ? picked.slice(0, 1) : picked.filter(p => p !== GALLERY)).filter(p => uriOf.has(p));
  const shown = shownIds.map(p => uriOf.get(p) as string);
  const shownPoints = shownIds.map(p => points[p] ?? PHOTO_POINT);

  if (trip === undefined) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  if (!trip) return <JourneyGone />;
  if (!canEditTrip(trip)) {
    return (
      <Screen>
        <Text>Only the journey’s owner or an admin can change its cover.</Text>
      </Screen>
    );
  }

  const changeStyle = (next: 'photo' | 'collage') => {
    setStyle(next);
    setDirty(true);
    if (next === 'collage') {
      // Start from the photos picked for you, keeping a photo already picked first.
      const chosen = picked.filter(p => p !== GALLERY);
      const auto = resolveCover({ style: 'auto', media: [] }, asCoverPhotos(list)).ids;
      const start = chosen.length >= 2 ? chosen : [...new Set([...chosen, ...auto])].slice(0, MAX_COLLAGE);
      setPicked(start);
    } else {
      setPicked(picked.slice(0, 1).length ? picked.slice(0, 1) : photos.slice(0, 1).map(p => p.id));
    }
  };

  const tap = (photoId: string) => {
    setDirty(true);
    if (style === 'photo') return setPicked([photoId]);
    if (picked.includes(photoId)) return setPicked(picked.filter(p => p !== photoId));
    if (picked.length >= MAX_COLLAGE) return toast(`A collage holds up to ${MAX_COLLAGE} photos. Tap one to take it out first.`);
    setPicked([...picked, photoId]);
  };

  const fromGallery = async () => {
    if (adding) return;
    try {
      const [photo] = await pickPhotos(false, () => setAdding(true));
      if (!photo) return;
      const uri = await persistCoverPhoto(photo.uri, photo);
      // Kept as a draft until Save: the old gallery file stays until then.
      setGallery(uri);
      setStyle('photo');
      setPicked([GALLERY]);
      // Another photo: it starts from where every photo starts.
      setPoints(({ [GALLERY]: _old, ...others }) => others);
      setDirty(true);
    } catch (e) {
      toast(userMessage(e, 'Could not add the photo'));
    } finally {
      setAdding(false);
    }
  };

  const canSave = style === 'photo' ? picked.length === 1 : picked.filter(p => p !== GALLERY).length >= 2;

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const usesGallery = style === 'photo' && picked[0] === GALLERY;
      if (usesGallery) {
        await saveGalleryCover(trip.id, gallery, points[GALLERY]);
      } else {
        await updateTrip(trip.id, { cover_layout: serializeCoverLayout({ style, media: picked.filter(p => p !== GALLERY), focus: points }) });
        // A gallery photo replaced by the journey's own photos goes, as "remove cover" always did.
        if (trip.cover_uri) await setTripCover(trip.id, null);
      }
      const saved = await getTrip(trip.id);
      // A live trip link: the page and the link card show the new cover now (backup is on for a link).
      if (saved && user && !offlineMode && saved.visibility === 'link' && saved.share_id && !saved.owner_id) {
        await pushTripNow(user.id, saved.id).catch(() => undefined);
        await makeCard(saved);
      }
      toast(saved?.visibility === 'link' ? 'Cover saved. The trip link shows it too.' : 'Cover saved');
      leave(() => goBackOrJourney(tripId));
    } catch (e) {
      toast(userMessage(e, 'Could not save the cover'));
    } finally {
      setSaving(false);
    }
  };

  const move = (i: number, point: CoverPoint) => {
    setPoints(now => ({ ...now, [shownIds[i]]: point }));
    setDirty(true);
  };

  const cardWidth = Math.min(width - 32, 520);
  const tile = Math.floor((Math.min(width, 560) - 32 - 3 * 8) / 4);
  const place = [trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · ');
  const grid = [...(gallery ? [{ id: GALLERY, uri: gallery }] : []), ...photos].filter(p => style === 'photo' || p.id !== GALLERY);

  return (
    <Screen>
      <TripCover
        uri={shown[0] ?? null}
        uris={shown.length >= 2 ? shown : null}
        points={shownPoints}
        onMove={shown.length ? move : undefined}
        art={coverArtFor(trip.trip_type, trip.id)}
        gradient={[colors.heroStart, colors.heroEnd]}
        style={{ borderRadius: 22, padding: 16, minHeight: 210, justifyContent: 'flex-end' }}
      >
        {/* The words lie on the photo; a finger on them moves it too. */}
        <View pointerEvents="none">
          {place ? <Text style={{ color: '#ffffffd9', fontSize: 13 }}>{place}</Text> : null}
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }} numberOfLines={2}>
            {trip.title}
          </Text>
        </View>
      </TripCover>
      {shown.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Icon name="cursor-move" size={16} color={colors.primary} />
          <Text style={{ color: colors.muted, fontSize: 13, flex: 1 }}>
            {shown.length >= 2 ? 'Drag a photo to move it, so faces show.' : 'Drag the photo to move it, so faces show.'}
          </Text>
          <Button compact icon="crop" onPress={() => setCropping(true)} contentStyle={{ minHeight: 44 }} accessibilityLabel="Crop the cover photo">
            Crop
          </Button>
        </View>
      ) : null}

      <PhotoCrop
        visible={cropping}
        pictures={coverFrames(shown.length, { width: width - 32, height: COVER_HEIGHT }).map((frame, i) => ({ uri: shown[i], point: shownPoints[i] ?? PHOTO_POINT, frame }))}
        onClose={() => setCropping(false)}
        onDone={next => {
          setCropping(false);
          next.forEach((point, i) => move(i, point));
        }}
      />

      <SegmentedButtons
        style={{ marginTop: 8 }}
        value={style}
        onValueChange={v => changeStyle(v as 'photo' | 'collage')}
        buttons={[
          { value: 'photo', label: 'One photo', icon: 'image-outline' },
          { value: 'collage', label: 'Collage', icon: 'view-grid-outline', disabled: photos.length < 2 },
        ]}
      />
      <Text style={{ color: colors.muted, fontSize: 13, marginTop: 8 }}>
        {style === 'photo'
          ? 'Tap the photo for the cover.'
          : `Tap up to ${MAX_COLLAGE} photos, in the order you want them. The first one is the big one.`}
      </Text>

      {photos.length === 0 && !gallery ? (
        <Text style={{ color: colors.muted, marginTop: 16 }}>Add photos to your moments, then pick one or make a collage here.</Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {grid.map(p => {
            const at = picked.indexOf(p.id);
            const on = at >= 0 && (style === 'collage' || at === 0);
            return (
              <Pressable
                key={p.id}
                onPress={() => tap(p.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={p.id === GALLERY ? 'Photo from your gallery' : 'Journey photo'}
                style={{ width: tile, height: tile, borderRadius: 12, overflow: 'hidden', borderWidth: 3, borderColor: on ? colors.primary : 'transparent' }}
              >
                <MediaThumb uri={p.uri} style={{ flex: 1 }} small />
                {on && style === 'collage' ? (
                  <View style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{at + 1}</Text>
                  </View>
                ) : null}
                {p.id === GALLERY ? (
                  <View style={{ position: 'absolute', left: 4, bottom: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 2 }}>
                    <Icon name="cellphone" size={12} color="#fff" />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}

      {style === 'photo' ? (
        <Button icon="image-plus" onPress={() => void fromGallery()} loading={adding} disabled={adding || saving} style={{ alignSelf: 'flex-start', marginTop: 8 }}>
          Choose from your gallery
        </Button>
      ) : null}
      {style === 'photo' && picked[0] === GALLERY ? (
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          A gallery photo stays on this {DEVICE}. The trip link’s page shows a collage of the journey’s own photos instead.
        </Text>
      ) : null}

      {trip.visibility === 'link' && trip.share_id ? (
        <View style={{ marginTop: 20 }}>
          <Text style={{ fontWeight: '700', marginBottom: 8 }}>How the trip link looks in chats</Text>
          <View style={{ borderRadius: 14, overflow: 'hidden', alignSelf: 'flex-start' }}>
            <StoryCard
              key={`${style}-${shown.join('|')}`}
              title={trip.title}
              place={place}
              line=""
              uris={shown}
              points={shownPoints}
              art={coverArtFor(trip.trip_type, trip.id)}
              width={cardWidth}
            />
          </View>
        </View>
      ) : null}

      <Button mode="contained" onPress={() => void save()} loading={saving} disabled={!canSave || saving} style={{ marginTop: 20 }} contentStyle={{ minHeight: 48 }}>
        Save cover
      </Button>
      {!canSave && style === 'collage' ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: 6, textAlign: 'center' }}>Pick at least 2 photos for a collage.</Text> : null}
      <Button onPress={() => leave(() => goBackOrJourney(tripId))} style={{ marginTop: 6 }}>
        Cancel
      </Button>
      {maker}
    </Screen>
  );
}

