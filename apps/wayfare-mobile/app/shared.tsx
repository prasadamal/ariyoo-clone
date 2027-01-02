import { useShareIntentContext } from 'expo-share-intent';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, View } from 'react-native';
import { Button, SegmentedButtons, Text } from 'react-native-paper';
import { TextInput } from '../src/ui/TextInput';
import { useAuth } from '../src/context/AuthContext';
import { useToast } from '../src/context/ToastContext';
import { canAddMoments, canEditTrip, isPartnerTrip } from '../src/lib/crewRules';
import { partnerCanAdd } from '../src/lib/tripPartners';
import { ensureEverydayTrip } from '../src/lib/everyday';
import { goBackOrHome } from '../src/lib/goBack';
import { listTrips, type LocalTrip } from '../src/lib/localDb';
import { loadPins } from '../src/lib/pins';
import { saveSharedMoment, saveSharedNote } from '../src/lib/shareIn';
import { datesFollow } from '../src/lib/tripDates';
import { separateSharedFiles } from '../src/lib/sharedFiles';
import { heldClips, journeyForDay, MAX_PHOTOS_PER_MOMENT, sharedMedia, sharedText, shareTargets, type SharedIn } from '../src/lib/shareInRules';
import { sharedPhotosTakenAt } from '../src/lib/sharedPhotoTime';
import { toDayString } from '../src/lib/format';
import { tripStatus } from '../src/lib/tripList';
import { useAppTheme } from '../src/theme';
import { Icon } from '../src/ui/Icon';
import { MediaThumb } from '../src/ui/MediaThumb';
import { Screen } from '../src/ui/Screen';
import { userMessage } from '../src/lib/userMessage';
import { DEVICE } from '../src/lib/device';

const STATUS_WORD = { ongoing: 'On the road', upcoming: 'Coming up', completed: 'Done' } as const;

/**
 * Something shared into Wayfare from WhatsApp, Instagram, the gallery or any app: pick the journey,
 * keep it as a moment or a note. A moment saves and goes straight back to the app you came from;
 * a note opens the journey's notes.
 */
export default function SharedIntoWayfare() {
  const { colors } = useAppTheme();
  const toast = useToast();
  const { user } = useAuth();
  const { shareIntent, resetShareIntent } = useShareIntentContext();
  const [trips, setTrips] = useState<LocalTrip[]>([]);
  const [tripId, setTripId] = useState<string | null>(null);
  const [kind, setKind] = useState<'moment' | 'note'>('moment');
  const [text, setText] = useState(() => sharedText(shareIntent));
  // A second share while this screen is open brings its own words (its photos already follow it).
  const incomingText = sharedText(shareIntent);
  const firstText = useRef(true);
  useEffect(() => {
    if (firstText.current) {
      firstText.current = false;
      return;
    }
    setText(incomingText);
  }, [incomingText]);
  // However this screen closes (Android back, a swipe down, Cancel or Save), the share is used up.
  // Otherwise the app would open "Save to Wayfare" again straight after back.
  // (The library hands out a new reset function on every render, so the latest one is kept in a ref.)
  const resetRef = useRef(resetShareIntent);
  resetRef.current = resetShareIntent;
  useEffect(() => () => resetRef.current(), []);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  // Two photos with the same file name come as one: each gets a file of its own before it is shown and saved.
  const [separate, setSeparate] = useState<SharedIn>(shareIntent);
  const separating = useRef<Promise<SharedIn>>(Promise.resolve(shareIntent));
  useEffect(() => {
    let live = true;
    setSeparate(shareIntent);
    separating.current = separateSharedFiles(shareIntent);
    void separating.current.then(s => live && setSeparate(s));
    return () => {
      live = false;
    };
  }, [shareIntent]);
  const media = sharedMedia(separate);
  const clipsLeftOut = heldClips(shareIntent);
  // When the photos were taken (the camera writes it into them): the moment goes on that day, and
  // the journey whose dates hold that day is picked for you (until you pick one yourself).
  const [takenAt, setTakenAt] = useState<string | null>(null);
  const pickedByHand = useRef(false);
  const mediaKey = media.map(f => f.path).join('|');
  useEffect(() => {
    let live = true;
    setTakenAt(null);
    if (media.length) void sharedPhotosTakenAt(media).then(t => live && setTakenAt(t));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaKey]);
  useEffect(() => {
    if (!takenAt || pickedByHand.current || !trips.length) return;
    const match = journeyForDay(trips, toDayString(new Date(takenAt)), toDayString(new Date()));
    if (match) setTripId(match.id);
  }, [takenAt, trips]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      (async () => {
        await ensureEverydayTrip().catch(() => null);
        const [list, pins] = await Promise.all([listTrips(), loadPins(user?.id ?? 'guest')]);
        if (!live) return;
        // Not a trip you only look at, nor one whose owner has closed adding: the cloud would refuse it.
        const open = await Promise.all(list.map(async t => canAddMoments(t) && (!isPartnerTrip(t) || (await partnerCanAdd(t.id)))));
        if (!live) return;
        const ordered = shareTargets(list.filter((_, i) => open[i]), new Date(), pins);
        setTrips(ordered);
        setTripId(prev => prev ?? ordered[0]?.id ?? null);
      })();
      return () => {
        live = false;
      };
    }, [user?.id])
  );

  const trip = trips.find(t => t.id === tripId) ?? null;
  const noteAllowed = !!trip && trip.trip_type !== 'everyday' && canEditTrip(trip);
  const mode = kind === 'note' && !noteAllowed ? 'moment' : kind;
  const nothing = !text.trim() && !media.length;

  const done = (backToApp: boolean) => {
    resetShareIntent();
    if (backToApp) {
      // Back to the app you shared from (Wayfare steps aside, it doesn't close your journal).
      goBackOrHome();
      BackHandler.exitApp();
    }
  };

  const save = async () => {
    if (busy.current || !trip || nothing) return;
    busy.current = true;
    setSaving(true);
    const separated = separating.current;
    try {
      if (mode === 'note') {
        if (!text.trim()) throw new Error('Notes keep words and links. Save photos as a moment instead.');
        await saveSharedNote(trip.id, text);
        toast(`Saved to ${trip.title} notes`);
        done(false);
        router.replace({ pathname: '/trip/[id]', params: { id: trip.id, tab: 'pack' } });
      } else {
        const parts = await separated;
        const { entryId, said: left } = await saveSharedMoment(trip.id, text, parts, takenAt);
        // Wayfare steps aside now, so the dates are only offered where someone can still answer.
        const news = await datesFollow(trip.id, [{ id: entryId, at: takenAt ?? new Date().toISOString(), known: Boolean(takenAt) || !sharedMedia(parts).length }], { offers: false });
        const said = [left, news?.kind === 'set' ? news.said : null].filter(Boolean).join(' ');
        toast(said ? `Saved to ${trip.title}. ${said}` : `Saved to ${trip.title}`);
        // Something stayed out, or the dates moved: it is said here, before Wayfare steps aside.
        if (said) await new Promise(resolve => setTimeout(resolve, 2500));
        done(true);
      }
    } catch (e) {
      toast(userMessage(e, 'Could not save it. Try again.'));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Text style={{ color: colors.muted, marginBottom: 14 }}>Pick the journey, then keep it as a moment or a note.</Text>

      <Text style={{ fontWeight: '700', marginBottom: 8 }}>Journey</Text>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        {trips.map(t => {
          const on = t.id === tripId;
          const everyday = t.trip_type === 'everyday';
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                pickedByHand.current = true;
                setTripId(t.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, maxWidth: 220, borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primaryContainer : colors.surface }}
            >
              <Text numberOfLines={1} style={{ fontWeight: '700', color: on ? colors.onPrimaryContainer : colors.onSurface }}>
                {t.title}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{everyday ? 'Diary' : STATUS_WORD[tripStatus(t)]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <SegmentedButtons
        style={{ marginTop: 16 }}
        value={mode}
        onValueChange={v => {
          if (v === 'note' && !noteAllowed) {
            toast(trip?.trip_type === 'everyday' ? 'Notes belong to a journey. Pick one above.' : 'Only the journey owner and admins add notes.');
            return;
          }
          setKind(v as 'moment' | 'note');
        }}
        buttons={[
          { value: 'moment', label: 'Moment', icon: 'image-text' },
          { value: 'note', label: 'Note', icon: 'note-text-outline' },
        ]}
      />

      {media.length && mode === 'moment' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 14 }}>
          {media.slice(0, MAX_PHOTOS_PER_MOMENT).map((f, i) => (
            <MediaThumb key={f.path + i} uri={f.path} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: colors.surfaceVariant }} small />
          ))}
        </ScrollView>
      ) : null}
      {media.length > MAX_PHOTOS_PER_MOMENT && mode === 'moment' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 }}>
          <Icon name="information-outline" size={16} color={colors.muted} />
          <Text style={{ color: colors.muted, flex: 1 }}>
            {`A moment holds up to ${MAX_PHOTOS_PER_MOMENT}. The first ${MAX_PHOTOS_PER_MOMENT} of ${media.length} are saved; share the others again for a second moment.`}
          </Text>
        </View>
      ) : null}
      {media.length && mode === 'note' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 }}>
          <Icon name="information-outline" size={16} color={colors.muted} />
          <Text style={{ color: colors.muted, flex: 1 }}>Notes keep the words and links. Photos go in a moment.</Text>
        </View>
      ) : null}

      {clipsLeftOut ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 }}>
          <Icon name="information-outline" size={16} color={colors.muted} />
          <Text style={{ color: colors.muted, flex: 1 }}>
            {clipsLeftOut === 1 ? 'The video clip' : `${clipsLeftOut} video clips`} can’t be saved in Wayfare yet. Photos and words are kept.
          </Text>
        </View>
      ) : null}
      <TextInput
        mode="outlined"
        label={mode === 'note' ? 'Note' : 'What about it?'}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={5000}
        style={{ marginTop: 14, minHeight: 110 }}
      />
      {media.some(f => f.mimeType?.startsWith('video')) && mode === 'moment' ? (
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>Video clips stay on this {DEVICE} (they are not backed up).</Text>
      ) : null}

      <Button mode="contained" onPress={save} loading={saving} disabled={saving || !trip || nothing} style={{ marginTop: 18 }}>
        {mode === 'note' ? 'Save note' : 'Save moment'}
      </Button>
      <Button
        onPress={() => {
          resetShareIntent();
          goBackOrHome();
        }}
        style={{ marginTop: 6 }}
      >
        Cancel
      </Button>
    </Screen>
  );
}
