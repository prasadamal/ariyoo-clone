import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Button, IconButton, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { storyLinkUrl } from '../../../src/config';
import { useAuth } from '../../../src/context/AuthContext';
import { useToast } from '../../../src/context/ToastContext';
import { useCloudBackup } from '../../../src/features/sync/useCloudBackup';
import { tripRole } from '../../../src/lib/crewRules';
import { formatDateRange, formatKm } from '../../../src/lib/format';
import { buildJourneyWrapped, type JourneyWrapped } from '../../../src/lib/journeyWrapped';
import { getTrip, listEntries, listTrackPoints, listTripMedia, type LocalTrip } from '../../../src/lib/localDb';
import { isAudio, isPhoto } from '../../../src/lib/media';
import { sketchPath } from '../../../src/lib/routeSketch';
import { shareTripStory } from '../../../src/lib/shareTrip';
import { sharedMessage } from '../../../src/lib/storyLink';
import { track } from '../../../src/lib/telemetry';
import { tripCoverUri } from '../../../src/lib/tripCover';
import { userMessage } from '../../../src/lib/userMessage';
import { Confetti } from '../../../src/ui/Confetti';
import { coverArtFor } from '../../../src/ui/coverArt';
import { Icon } from '../../../src/ui/Icon';

const LOGO = require('../../../assets/logo-mark.png');
const GRADIENTS: [string, string, string][] = [
  ['#2a0045', '#6a01a3', '#c2410c'],
  ['#0f172a', '#1e3a8a', '#6a01a3'],
  ['#3f0263', '#9d174d', '#f59e0b'],
  ['#052e16', '#0f766e', '#6a01a3'],
  ['#1c1917', '#3f0263', '#6a01a3'],
];

function Big({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ width: '50%', paddingVertical: 10 }}>
      <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={{ color: '#ffffffcc', fontSize: 13 }}>{label}</Text>
    </View>
  );
}

function Kicker({ children }: { children: string }) {
  return <Text style={{ color: '#ffffffb3', fontWeight: '800', letterSpacing: 2, fontSize: 12 }}>{children}</Text>;
}

/**
 * Journey wrapped: a few swipeable pages telling a tracked journey's story (route, numbers, moments,
 * places), ending with the journey's trip link to send to family and friends.
 */
export default function JourneyWrappedScreen() {
  // celebrate=1: opened as the journey was completed.
  const { id, celebrate } = useLocalSearchParams<{ id: string; celebrate?: string }>();
  const { width } = useWindowDimensions();
  const { user, offlineMode } = useAuth();
  const { ensureBackup } = useCloudBackup();
  const toast = useToast();
  const [trip, setTrip] = useState<LocalTrip | null>(null);
  const [w, setW] = useState<JourneyWrapped | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [burst, setBurst] = useState(0);
  const pager = useRef<ScrollView>(null);
  const pageRefs = useRef<(View | null)[]>([]);

  useEffect(() => {
    (async () => {
      const t = await getTrip(String(id));
      if (!t) return;
      setTrip(t);
      const [entries, points, media] = await Promise.all([listEntries(t.id), listTrackPoints(t.id), listTripMedia(t.id)]);
      setW(
        buildJourneyWrapped({
          trip: t,
          moments: entries.map(e => ({ recorded_at: e.recorded_at, place_name: e.place_name, mood: e.mood })),
          points,
          photos: media.filter(m => isPhoto(m.mime_type)).length,
          voiceNotes: media.filter(m => isAudio(m.mime_type)).length,
        })
      );
      setCover(await tripCoverUri(t).catch(() => null));
      if (celebrate === '1') setBurst(1);
    })().catch(() => undefined);
  }, [id, celebrate]);

  const linkUrl = trip?.visibility === 'link' && trip.share_id ? storyLinkUrl(trip.share_id) : null;
  const canLink = Boolean(trip) && !offlineMode && tripRole(trip!) === 'owner';
  const cardW = width - 32;
  const shape = useMemo(() => (w && w.route.length >= 2 ? sketchPath(w.route, cardW - 44, 220, 18) : null), [w, cardW]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  // Set the page straight away: a scroll the app makes itself doesn't report its end everywhere (iOS, web).
  const goTo = (i: number) => {
    setPage(i);
    pager.current?.scrollTo({ x: i * width, animated: true });
  };

  const sharePage = async () => {
    if (!trip) return;
    setSharing(true);
    try {
      const uri = await captureRef(pageRefs.current[page]!, { format: 'png', quality: 1, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `${trip.title} wrapped` });
      else await Share.share({ message: `${trip.title} wrapped, on Wayfare${linkUrl ? `\n${linkUrl}` : ''}` });
      void track('recap_shared');
    } catch {
      await Share.share({ message: `${trip.title} wrapped, on Wayfare${linkUrl ? `\n${linkUrl}` : ''}` }).catch(() => undefined);
    } finally {
      setSharing(false);
    }
  };

  /** The journey's trip link: share the one already made, or make it (asks to back up first). */
  const shareLink = async () => {
    if (!trip || linking) return;
    if (linkUrl) {
      await Share.share({ message: `${trip.title} on Wayfare: follow along, day by day.\n${linkUrl}`, title: trip.title }).catch(() => undefined);
      return;
    }
    if (!user || !(await ensureBackup({ title: 'Back up to share a link?', body: 'A trip link reads this journey from the cloud, so cloud backup needs to be on. Your journeys, moments, photos and routes are then saved privately to your account. You can turn backup off in Settings.', yes: 'Back up and share' }))) return;
    const go = async () => {
      setLinking(true);
      try {
        const r = await shareTripStory(trip, user.id);
        const note = sharedMessage(r.pendingUploads);
        if (note) toast(note);
        setTrip((await getTrip(trip.id)) ?? trip);
      } catch (e) {
        Alert.alert('Link not shared', userMessage(e, 'Could not share the link'));
      } finally {
        setLinking(false);
      }
    };
    Alert.alert(
      'Share a trip link?',
      'Anyone with the link can read this journey’s moments, photos, moods and place names, day by day, without the app. They can read it, not change it. Money, routes, weather and voice notes stay private. You can stop sharing any time from the journey’s menu.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Share link', onPress: () => void go() }]
    );
  };

  if (!trip || !w) {
    return (
      <LinearGradient colors={GRADIENTS[0]} style={{ flex: 1, justifyContent: 'center' }}>
        <ActivityIndicator color="#fff" />
      </LinearGradient>
    );
  }

  const pages: { key: string; body: React.ReactNode }[] = [
    {
      key: 'intro',
      body: (
        <>
          <View style={{ height: 220, borderRadius: 22, overflow: 'hidden' }}>
            <Image source={cover ? { uri: cover } : coverArtFor(trip.trip_type, trip.id)} style={StyleSheet.absoluteFill} contentFit="cover" />
            <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={StyleSheet.absoluteFill} />
          </View>
          <View style={{ marginTop: 18 }}>
            <Kicker>JOURNEY WRAPPED</Kicker>
            <Text style={{ color: '#fff', fontSize: 34, fontWeight: '900', lineHeight: 38, marginTop: 6 }} numberOfLines={3}>
              {trip.title}
            </Text>
            <Text style={{ color: '#ffffffd9', marginTop: 4 }}>{[trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · ')}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, padding: 14, borderRadius: 18, backgroundColor: '#ffffff1f' }}>
            <Icon name={w.persona.icon} size={34} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#ffffffb3', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>THIS TRIP, YOU WERE</Text>
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20 }}>{w.persona.title}</Text>
              <Text style={{ color: '#ffffffd9' }}>{w.persona.blurb}</Text>
            </View>
          </View>
        </>
      ),
    },
    {
      key: 'route',
      body: (
        <>
          <Kicker>THE ROUTE</Kicker>
          <Text style={{ color: '#fff', fontSize: 52, fontWeight: '900', marginTop: 6 }} numberOfLines={1} adjustsFontSizeToFit>
            {formatKm(w.km)}
          </Text>
          <Text style={{ color: '#ffffffd9', fontSize: 16 }}>travelled, recorded by Wayfare</Text>
          {shape ? (
            <View style={{ marginTop: 16, borderRadius: 20, backgroundColor: '#ffffff14', alignItems: 'center' }}>
              <Svg width={cardW - 44} height={220}>
                <Path d={shape.d} stroke="#ffffff" strokeWidth={3.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                <Circle cx={shape.start.x} cy={shape.start.y} r={6} fill="#34d399" />
                <Circle cx={shape.end.x} cy={shape.end.y} r={6} fill="#fbbf24" />
              </Svg>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
            <Big value={`${w.days}`} label={w.days === 1 ? 'day' : 'days'} />
            {/* Points far apart (battery saver, a phone asleep) give no moving time: leave it out rather than show 0 min. */}
            {w.movingHours >= 0.1 ? (
              <Big value={w.movingHours >= 1 ? `${w.movingHours} h` : `${Math.round(w.movingHours * 60)} min`} label="on the move" />
            ) : null}
            {w.gainM >= 20 ? <Big value={`${w.gainM.toLocaleString('en-IN')} m`} label="climbed" /> : null}
            {w.maxAltitudeM != null && w.maxAltitudeM >= 100 ? <Big value={`${w.maxAltitudeM.toLocaleString('en-IN')} m`} label="highest point" /> : null}
            {w.longestDay ? <Big value={formatKm(w.longestDay.km)} label={`longest day (Day ${w.longestDay.day})`} /> : null}
          </View>
        </>
      ),
    },
    {
      key: 'moments',
      body: (
        <>
          <Kicker>THE MOMENTS</Kicker>
          <Text style={{ color: '#fff', fontSize: 52, fontWeight: '900', marginTop: 6 }}>{w.moments}</Text>
          <Text style={{ color: '#ffffffd9', fontSize: 16 }}>{w.moments === 1 ? 'moment written down' : 'moments written down'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 16 }}>
            <Big value={`${w.photos}`} label={w.photos === 1 ? 'photo' : 'photos'} />
            <Big value={`${w.voiceNotes}`} label={w.voiceNotes === 1 ? 'voice note' : 'voice notes'} />
          </View>
          {w.busiestDay ? (
            <View style={{ marginTop: 12, padding: 16, borderRadius: 18, backgroundColor: '#ffffff14' }}>
              <Text style={{ color: '#ffffffb3', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>BUSIEST DAY</Text>
              <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 2 }}>
                Day {w.busiestDay.day} · {w.busiestDay.moments} moments
              </Text>
            </View>
          ) : null}
          {w.topMood ? (
            <View style={{ marginTop: 10, padding: 16, borderRadius: 18, backgroundColor: '#ffffff14' }}>
              <Text style={{ color: '#ffffffb3', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>MOOD OF THE TRIP</Text>
              <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 2 }}>{w.topMood}</Text>
            </View>
          ) : null}
        </>
      ),
    },
    ...(w.placeCount
      ? [
          {
            key: 'places',
            body: (
              <>
                <Kicker>THE PLACES</Kicker>
                <Text style={{ color: '#fff', fontSize: 52, fontWeight: '900', marginTop: 6 }}>{w.placeCount}</Text>
                <Text style={{ color: '#ffffffd9', fontSize: 16 }}>{w.placeCount === 1 ? 'place on your moments' : 'places on your moments'}</Text>
                <View style={{ marginTop: 18, gap: 10 }}>
                  {w.places.map((p, i) => (
                    <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#ffffff26', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>{i + 1}</Text>
                      </View>
                      <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                        {p}
                      </Text>
                    </View>
                  ))}
                  {w.placeCount > w.places.length ? <Text style={{ color: '#ffffffb3' }}>and {w.placeCount - w.places.length} more</Text> : null}
                </View>
              </>
            ),
          },
        ]
      : []),
    {
      key: 'link',
      body: (
        <>
          <Kicker>RELIVE IT</Kicker>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900', lineHeight: 34, marginTop: 6 }}>Send {trip.title} to the people who missed it.</Text>
          <Text style={{ color: '#ffffffd9', marginTop: 8, lineHeight: 21 }}>
            The trip link opens the journey day by day in any browser, no app needed. Money, routes and voice notes stay private.
          </Text>
          {linkUrl ? (
            <View style={{ marginTop: 18, padding: 14, borderRadius: 16, backgroundColor: '#ffffff1f', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="link-variant" size={20} color="#fff" />
              <Text style={{ color: '#fff', flex: 1 }} numberOfLines={2} selectable>
                {linkUrl.replace(/^https:\/\//, '')}
              </Text>
            </View>
          ) : null}
          {canLink ? (
            <Button mode="contained" icon="link-variant" buttonColor="#fff" textColor="#3f0263" onPress={shareLink} loading={linking} disabled={linking} style={{ marginTop: 16 }} contentStyle={{ height: 48 }}>
              {linkUrl ? 'Share trip link' : 'Make and share the trip link'}
            </Button>
          ) : null}
        </>
      ),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#1c1917' }}>
      <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll} style={StyleSheet.absoluteFill}>
        {pages.map((p, i) => (
          <LinearGradient key={p.key} colors={GRADIENTS[i % GRADIENTS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width, flex: 1 }}>
            <SafeAreaView style={{ flex: 1 }}>
              <ScrollView contentContainerStyle={{ paddingTop: 64, paddingBottom: 130, paddingHorizontal: 16 }}>
                {/* What gets shared as a picture: this page's card, with the Wayfare mark. */}
                <View ref={r => { pageRefs.current[i] = r; }} collapsable={false} style={{ borderRadius: 26, overflow: 'hidden' }}>
                  <LinearGradient colors={GRADIENTS[i % GRADIENTS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 22 }}>
                    {p.body}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 22 }}>
                      <Image source={LOGO} style={{ width: 30, height: 17 }} contentFit="contain" tintColor="#ffffff" />
                      <Text style={{ color: '#ffffffb3', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 }}>JOURNALED ON WAYFARE</Text>
                    </View>
                  </LinearGradient>
                </View>
              </ScrollView>
            </SafeAreaView>
          </LinearGradient>
        ))}
      </ScrollView>

      {/* On top: close, and one bar per page (tap a bar to jump). */}
      <SafeAreaView edges={['top']} style={{ position: 'absolute', left: 0, right: 0, top: 0 }} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 4 }}>
          <View style={{ flex: 1, flexDirection: 'row', gap: 4, paddingLeft: 8 }}>
            {pages.map((p, i) => (
              <Pressable key={p.key} onPress={() => goTo(i)} hitSlop={{ top: 14, bottom: 14 }} accessibilityRole="button" accessibilityLabel={`Page ${i + 1} of ${pages.length}`} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= page ? '#ffffff' : '#ffffff4d' }} />
            ))}
          </View>
          <IconButton icon="close" iconColor="#fff" onPress={() => router.back()} accessibilityLabel="Close" />
        </View>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 16 }}>
          <Button mode="contained" icon="share-variant" buttonColor="#fff" textColor="#3f0263" onPress={sharePage} loading={sharing} disabled={sharing} style={{ flex: 1 }} contentStyle={{ height: 48 }}>
            Share this page
          </Button>
          {page < pages.length - 1 ? (
            <Button mode="outlined" textColor="#fff" style={{ borderColor: '#ffffff80' }} contentStyle={{ height: 48 }} onPress={() => goTo(page + 1)} accessibilityLabel="Next page">
              Next
            </Button>
          ) : null}
        </View>
      </SafeAreaView>
      <Confetti burst={burst} />
    </View>
  );
}
