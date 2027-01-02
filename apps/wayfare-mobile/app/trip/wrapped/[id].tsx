import { goBackOrJourney } from '../../../src/lib/goBack';
import { maybeAskForReview } from '../../../src/lib/askForReview';
import { JourneyGone } from '../../../src/ui/JourneyGone';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Share, View } from 'react-native';
import { Button, IconButton, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { storyLinkUrl } from '../../../src/config';
import { useAuth } from '../../../src/context/AuthContext';
import { useToast } from '../../../src/context/ToastContext';
import { useCloudBackup } from '../../../src/features/sync/useCloudBackup';
import { tripRole } from '../../../src/lib/crewRules';
import { formatDateRange } from '../../../src/lib/format';
import { buildJourneyWrapped, wrappedHighlights, type JourneyWrapped } from '../../../src/lib/journeyWrapped';
import { getTrip, listEntries, listTrackPoints, listTripMedia, type LocalTrip } from '../../../src/lib/localDb';
import { isAudio, isPhoto } from '../../../src/lib/media';
import { sketchPath } from '../../../src/lib/routeSketch';
import { shareTripStory } from '../../../src/lib/shareTrip';
import { useStoryCardMaker } from '../../../src/features/trip/useStoryCardMaker';
import { sharedMessage } from '../../../src/lib/storyLink';
import { track } from '../../../src/lib/telemetry';
import { userMessage } from '../../../src/lib/userMessage';
import { usePageDimensions } from '../../../src/lib/pageWidth';
import { sizeForWords } from '../../../src/lib/fitWords';
import { Confetti } from '../../../src/ui/Confetti';
import { Icon } from '../../../src/ui/Icon';
import { FitText } from '../../../src/ui/FitText';

const LOGO = require('../../../assets/logo-mark.png');

function BigStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ width: '50%', paddingVertical: 10 }}>
      <FitText style={{ color: '#fff', fontSize: 30, fontWeight: '900' }} numberOfLines={1}>
        {value}
      </FitText>
      <Text style={{ color: '#ffffffcc', fontSize: 13 }}>{label}</Text>
    </View>
  );
}

function Kicker({ children }: { children: string }) {
  return <Text style={{ color: '#ffffffb3', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>{children}</Text>;
}

/**
 * Journey wrapped: one card telling a tracked journey's story (persona, distance, days, moments,
 * the route's shape, where you went), laid out like the year in travel. Below it: share the card
 * as a picture, and the journey's trip link to send to family and friends.
 */
export default function JourneyWrappedScreen() {
  // celebrate=1: opened as the journey was completed.
  const { id, celebrate } = useLocalSearchParams<{ id: string; celebrate?: string }>();
  const { width, fontScale } = usePageDimensions();
  const { user, offlineMode } = useAuth();
  const { ensureBackup } = useCloudBackup();
  const toast = useToast();
  const [trip, setTrip] = useState<LocalTrip | null>(null);
  // The page's edges and the card's.
  const headline = sizeForWords(trip?.title ?? '', 34, width - 76, { fontScale });
  const [w, setW] = useState<JourneyWrapped | null>(null);
  const [sharing, setSharing] = useState(false);
  // The wide card chats show for the trip link.
  const { maker, makeCard } = useStoryCardMaker();
  const [linking, setLinking] = useState(false);
  const [burst, setBurst] = useState(0);
  // Set when the journey isn't on this phone ('missing') or couldn't be read ('failed').
  const [gone, setGone] = useState<'missing' | 'failed' | null>(null);
  const cardRef = useRef<View>(null);

  useEffect(() => {
    (async () => {
      const t = await getTrip(String(id));
      if (!t) return setGone('missing');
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
      if (celebrate === '1') setBurst(1);
    })().catch(() => setGone('failed'));
  }, [id, celebrate]);

  // After the celebration of a journey just completed, Play's own rating card (once per install).
  const loaded = Boolean(trip);
  useEffect(() => {
    if (celebrate !== '1' || !loaded) return;
    const timer = setTimeout(() => void maybeAskForReview(), 4000);
    return () => clearTimeout(timer);
  }, [celebrate, loaded]);

  const linkUrl = trip?.visibility === 'link' && trip.share_id ? storyLinkUrl(trip.share_id) : null;
  const canLink = Boolean(trip) && !offlineMode && tripRole(trip!) === 'owner';
  // The route box: the screen's 16 px gutters, the card's 22 px padding, the box's 16 px padding.
  const routeW = width - 32 - 44 - 32;
  const shape = useMemo(() => (w && w.route.length >= 2 ? sketchPath(w.route, routeW, 150, 12) : null), [w, routeW]);
  const highlights = useMemo(() => (w ? wrappedHighlights(w) : null), [w]);

  const shareCard = async () => {
    if (!trip) return;
    setSharing(true);
    const message = `${trip.title} wrapped, on Wayfare${linkUrl ? `\n${linkUrl}` : ''}`;
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `${trip.title} wrapped` });
      else await Share.share({ message });
      void track('recap_shared');
    } catch {
      await Share.share({ message }).catch(() => undefined);
    } finally {
      setSharing(false);
    }
  };

  /** The journey's trip link: share the one already made, or make it (asks to back up first). */
  const shareLink = async () => {
    if (!trip || linking) return;
    if (linkUrl) {
      setLinking(true);
      await makeCard(trip);
      setLinking(false);
      await Share.share({ message: `${trip.title} on Wayfare: follow along, day by day.\n${linkUrl}`, title: trip.title }).catch(() => undefined);
      return;
    }
    if (!user || !(await ensureBackup({ title: 'Back up to share a link?', body: 'A trip link reads this journey from the cloud, so cloud backup needs to be on. Your journeys, moments, photos and routes are then saved privately to your account. You can turn backup off in Settings.', yes: 'Back up and share' }))) return;
    const go = async () => {
      setLinking(true);
      try {
        const r = await shareTripStory(trip, user.id, { beforeShare: makeCard });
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

  if (gone) return <JourneyGone failed={gone === 'failed'} />;
  if (!trip || !w || !highlights) {
    return (
      <LinearGradient colors={['#1c1917', '#2a0045', '#3f0263']} style={{ flex: 1, justifyContent: 'center' }}>
        <ActivityIndicator color="#fff" />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={['#1c1917', '#2a0045', '#3f0263']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
          <IconButton icon="close" iconColor="#fff" onPress={() => goBackOrJourney(id)} accessibilityLabel="Close" />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 40 }}>
          {/* What gets shared as a picture: the card, with the Wayfare mark. */}
          {/* Rounded on the screen only: the shared picture is the View inside, purple to its corners. */}
          <View style={{ borderRadius: 28, overflow: 'hidden' }}>
            <View ref={cardRef} collapsable={false}>
              <LinearGradient colors={['#6a01a3', '#3f0263', '#4c1d95']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 22 }}>
                <Text style={{ color: '#ffffffcc', fontWeight: '800', letterSpacing: 2 }}>WAYFARE · JOURNEY WRAPPED</Text>
                <Text style={{ color: '#fff', fontSize: headline, fontWeight: '900', marginTop: 8, lineHeight: headline + 4 }} numberOfLines={3}>
                  {trip.title}
                </Text>
                <Text style={{ color: '#ffffffd9', marginTop: 4 }}>{[trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · ')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, padding: 12, borderRadius: 18, backgroundColor: '#ffffff1f' }}>
                  <Icon name={w.persona.icon} size={34} color="#fff" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{w.persona.title}</Text>
                    <Text style={{ color: '#ffffffd9' }}>{w.persona.blurb}</Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
                  {highlights.big.map(b => (
                    <BigStat key={b.label} value={b.value} label={b.label} />
                  ))}
                </View>

                {/* The route's shape, start (green) to finish (amber). */}
                {shape ? (
                  <View style={{ marginTop: 14, padding: 16, borderRadius: 18, backgroundColor: '#ffffff14' }}>
                    <Kicker>THE ROUTE</Kicker>
                    <Svg width={routeW} height={150} style={{ marginTop: 8 }}>
                      <Path d={shape.d} stroke="#ffffff" strokeWidth={3.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                      <Circle cx={shape.start.x} cy={shape.start.y} r={6} fill="#34d399" />
                      <Circle cx={shape.end.x} cy={shape.end.y} r={6} fill="#fbbf24" />
                    </Svg>
                  </View>
                ) : null}

                {/* Where you went: a statement to show off, not a list to tap. */}
                {w.placeCount ? (
                  <View style={{ marginTop: 8, padding: 16, borderRadius: 18, backgroundColor: '#ffffff14' }}>
                    <Kicker>WHERE YOU WENT</Kicker>
                    <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900', marginTop: 2 }}>
                      {w.placeCount} {w.placeCount === 1 ? 'place' : 'places'}
                    </Text>
                    <Text style={{ color: '#ffffffe6', fontSize: 15, lineHeight: 24, marginTop: 6 }}>
                      {w.places.map(p => p.replace(/ /g, '\u00a0')).join('   ')}
                      {w.placeCount > w.places.length ? `   +${w.placeCount - w.places.length}\u00a0more` : ''}
                    </Text>
                  </View>
                ) : null}

                {/* The journey's character in up to four small tiles. */}
                {highlights.tiles.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    {highlights.tiles.map(t => (
                      <View key={t.label} style={{ width: '47%', flexGrow: 1, padding: 12, borderRadius: 16, backgroundColor: '#ffffff14' }}>
                        <Text style={{ color: '#ffffffb3', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 }}>{t.label.toUpperCase()}</Text>
                        <FitText style={{ color: '#fff', fontSize: 18, fontWeight: '900', marginTop: 4 }} numberOfLines={1}>
                          {t.value}
                        </FitText>
                        {t.note ? <Text style={{ color: '#ffffffcc', fontSize: 12, marginTop: 1 }}>{t.note}</Text> : null}
                      </View>
                    ))}
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 18 }}>
                  <Image source={LOGO} style={{ width: 30, height: 17 }} contentFit="contain" tintColor="#ffffff" />
                  <Text style={{ color: '#ffffffb3', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 }}>JOURNALED ON WAYFARE</Text>
                </View>
              </LinearGradient>
            </View>
          </View>

          <Button mode="contained" icon="share-variant" buttonColor="#fff" textColor="#3f0263" style={{ marginTop: 18 }} contentStyle={{ minHeight: 48 }} onPress={shareCard} loading={sharing} disabled={sharing}>
            Share my journey
          </Button>

          {/* The trip link: the journey day by day, for the people who missed it. */}
          {linkUrl || canLink ? (
            <View style={{ marginTop: 14 }}>
              {linkUrl ? (
                <View style={{ padding: 14, borderRadius: 16, backgroundColor: '#ffffff1f', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Icon name="link-variant" size={20} color="#fff" />
                  <Text style={{ color: '#fff', flex: 1 }} numberOfLines={2} selectable>
                    {linkUrl.replace(/^https:\/\//, '')}
                  </Text>
                </View>
              ) : null}
              {canLink ? (
                <Button mode="outlined" icon="link-variant" textColor="#fff" style={{ marginTop: linkUrl ? 10 : 0, borderColor: '#ffffff80' }} contentStyle={{ minHeight: 48 }} onPress={shareLink} loading={linking} disabled={linking}>
                  {linkUrl ? 'Share trip link' : 'Make and share the trip link'}
                </Button>
              ) : null}
              <Text style={{ color: '#ffffffb3', fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: 'center' }}>
                The trip link opens this journey day by day in any browser, no app needed. Money, routes and voice notes stay private.
              </Text>
            </View>
          ) : null}
        </ScrollView>
        {maker}
      </SafeAreaView>
      <Confetti burst={burst} />
    </LinearGradient>
  );
}
