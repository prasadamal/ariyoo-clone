import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Switch, Text } from 'react-native-paper';
import { captureRef } from 'react-native-view-shot';
import { WayfareShare } from '../../../modules/wayfare-share';
import { storyLinkUrl } from '../../../src/config';
import { useAuth } from '../../../src/context/AuthContext';
import { useToast } from '../../../src/context/ToastContext';
import { useCloudBackup } from '../../../src/features/sync/useCloudBackup';
import { tripRole } from '../../../src/lib/crewRules';
import { isEverydayTrip } from '../../../src/lib/everydayMemories';
import { shareTripStory } from '../../../src/lib/shareTrip';
import { sharedMessage } from '../../../src/lib/storyLink';
import { dayCount, formatDateRange, formatKm } from '../../../src/lib/format';
import { getTrip, type LocalTrip } from '../../../src/lib/localDb';
import { recapCaption, recapFacts } from '../../../src/lib/recapRules';
import { track } from '../../../src/lib/telemetry';
import { tripCoverUri } from '../../../src/lib/tripCover';
import { computeTripStats, type TripStats } from '../../../src/lib/tripStats';
import { useAppTheme } from '../../../src/theme';
import { Confetti } from '../../../src/ui/Confetti';
import { coverArtFor } from '../../../src/ui/coverArt';
import { userMessage } from '../../../src/lib/userMessage';

const LOGO = require('../../../assets/logo-mark.png');

/**
 * A journey as a story-shaped picture (9:16, the shape Instagram, WhatsApp and Snapchat stories use),
 * so nothing gets cropped: the cover blurred behind, a card with the journey in numbers in front.
 * Money is never on it. With the link switched on, the journey's trip link goes with the picture as
 * its caption (and is copied, for Instagram, which drops captions on stories).
 */
export default function TripRecapScreen() {
  // celebrate=1: opened by "Complete & see recap", so the journey's end gets a burst of confetti.
  const { id, celebrate } = useLocalSearchParams<{ id: string; celebrate?: string }>();
  const { colors } = useAppTheme();
  const { width: screenWidth } = useWindowDimensions();
  const frame = useRef<View>(null);
  const [trip, setTrip] = useState<LocalTrip | null>(null);
  const [stats, setStats] = useState<TripStats | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [linking, setLinking] = useState(false);
  // Whether the trip link goes with the picture. On by default once the journey has a link.
  const [withLink, setWithLink] = useState(false);
  const [burst, setBurst] = useState(0);
  const { user, offlineMode } = useAuth();
  const { ensureBackup } = useCloudBackup();
  const toast = useToast();

  useEffect(() => {
    (async () => {
      const t = await getTrip(id);
      if (!t) return;
      setTrip(t);
      setWithLink(t.visibility === 'link' && Boolean(t.share_id));
      setStats(await computeTripStats(t.id, t));
      if (celebrate === '1') setBurst(1);
      setCover(await tripCoverUri(t).catch(() => null));
    })().catch(() => undefined);
  }, [id, celebrate]);

  const linkUrl = trip && trip.visibility === 'link' && trip.share_id ? storyLinkUrl(trip.share_id) : null;

  /**
   * Turning the link on for the first time makes the journey's trip link (read-only, in a browser).
   * It asks first, and needs cloud backup on, since the page reads the cloud copy.
   */
  const makeLink = async (): Promise<boolean> => {
    if (!trip || !user) return false;
    if (!(await ensureBackup({ title: 'Back up to add a link?', body: 'A trip link reads this journey from the cloud, so cloud backup needs to be on. Your journeys, moments, photos and routes are then saved privately to your account. You can turn backup off in Settings.', yes: 'Back up and continue' }))) return false;
    const ok = await new Promise<boolean>(resolve =>
      Alert.alert(
        'Add a link to the full journey?',
        'Anyone with the link can read this journey’s moments, photos, moods and place names, day by day, without the app. They can read it, not change it. Money, routes, weather and voice notes stay private. You can turn the link off any time from Share in the journey’s menu.',
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Add link', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) }
      )
    );
    if (!ok) return false;
    setLinking(true);
    try {
      const r = await shareTripStory(trip, user.id, { openShare: false });
      const note = sharedMessage(r.pendingUploads);
      if (note) toast(note);
      setTrip((await getTrip(trip.id)) ?? trip);
      return true;
    } catch (e) {
      Alert.alert('Link not added', userMessage(e, 'Could not make the link'));
      return false;
    } finally {
      setLinking(false);
    }
  };

  const toggleLink = async (on: boolean) => {
    if (!on) return setWithLink(false);
    if (linkUrl) return setWithLink(true);
    if (await makeLink()) setWithLink(true);
  };

  const share = async () => {
    if (!trip) return;
    setSharing(true);
    const url = withLink ? linkUrl : null;
    const caption = recapCaption(trip.title, url);
    try {
      // Saved at 1080 × 1920 whatever the phone's screen, the size stories expect.
      const uri = await captureRef(frame, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1920 });
      if (url) await Clipboard.setStringAsync(url).catch(() => undefined);
      if (Platform.OS === 'android' && WayfareShare) await WayfareShare.shareImageWithText(uri, caption, trip.title);
      else if (Platform.OS === 'ios') await Share.share({ url: uri, message: caption });
      else if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: trip.title });
      else await Share.share({ message: caption });
      if (url) toast('Link copied too. On an Instagram story, paste it with the Link sticker.');
      void track('recap_shared');
    } catch {
      await Share.share({ message: caption }).catch(() => undefined);
    } finally {
      setSharing(false);
    }
  };

  if (!trip || !stats) return <ActivityIndicator style={{ marginTop: 60 }} color={colors.primary} />;
  // Only the owner can make the link; it asks to sign in or back up first (the page reads the cloud copy).
  const canLink = !offlineMode && Boolean(user) && tripRole(trip) === 'owner' && !isEverydayTrip(trip);
  const facts = recapFacts({
    days: Math.max(dayCount(trip.starts_on, trip.ends_on), 1),
    moments: stats.entryCount,
    photos: stats.photoCount,
    km: stats.distanceKm >= 0.5 ? formatKm(stats.distanceKm) : null,
  });
  // The preview is drawn at screen size; everything inside scales with its width.
  const W = Math.min(screenWidth - 96, 320);
  const s = W / 360;
  const picture = cover ? { uri: cover } : coverArtFor(trip.trip_type, trip.id);
  const place = [trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 16, alignItems: 'center', flexGrow: 1 }}>
        {/* The picture that gets shared, story-shaped (9:16). */}
        <View
          ref={frame}
          collapsable={false}
          style={{ width: W, height: (W * 16) / 9, borderRadius: 22 * s, overflow: 'hidden', backgroundColor: '#1b1218', justifyContent: 'center', alignItems: 'center' }}
        >
          <Image source={picture} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={28} />
          <LinearGradient colors={['rgba(20,10,20,0.25)', 'rgba(20,10,20,0.7)']} style={StyleSheet.absoluteFill} />
          <View style={{ width: W - 48 * s, borderRadius: 24 * s, overflow: 'hidden', backgroundColor: '#ffffff' }}>
            <View style={{ height: 250 * s }}>
              <Image source={picture} style={StyleSheet.absoluteFill} contentFit="cover" />
              <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.62)']} style={StyleSheet.absoluteFill} />
              <View style={{ position: 'absolute', left: 18 * s, right: 18 * s, bottom: 16 * s }}>
                <Text style={{ color: '#fff', fontSize: 30 * s, lineHeight: 34 * s, fontWeight: '900' }} numberOfLines={2}>
                  {trip.title}
                </Text>
                {place ? <Text style={{ color: '#ffffffe0', fontSize: 13 * s, marginTop: 3 * s }} numberOfLines={1}>{place}</Text> : null}
              </View>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 18 * s, paddingHorizontal: 8 * s }}>
              {facts.map(f => (
                <View key={f.label} style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ fontSize: 24 * s, fontWeight: '900', color: '#3f0263' }} numberOfLines={1} adjustsFontSizeToFit>
                    {f.value}
                  </Text>
                  <Text style={{ fontSize: 11 * s, color: '#6b5a78' }}>{f.label}</Text>
                </View>
              ))}
            </View>
            {stats.topMood ? (
              <Text style={{ textAlign: 'center', color: '#6b5a78', fontSize: 12 * s, marginTop: -6 * s, marginBottom: 6 * s }}>Mood of the trip: {stats.topMood}</Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 * s, paddingBottom: 16 * s, paddingTop: 4 * s }}>
              <Image source={LOGO} style={{ width: 30 * s, height: 17 * s }} contentFit="contain" />
              <Text style={{ color: '#6a01a3', fontWeight: '800', fontSize: 13 * s }}>Journaled on Wayfare</Text>
            </View>
          </View>
        </View>

        {canLink ? (
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, padding: 14, borderRadius: 16, backgroundColor: colors.surfaceVariant }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>Add a link to the full journey</Text>
              <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
                {withLink ? 'The link goes with the picture. Moments and photos only, never money.' : 'Friends can read every moment and photo in a browser. Money stays private.'}
              </Text>
            </View>
            {linking ? <ActivityIndicator color={colors.primary} /> : <Switch value={withLink} onValueChange={v => void toggleLink(v)} accessibilityLabel="Add a link to the full journey" />}
          </View>
        ) : null}
        <Button mode="contained" icon="share-variant" onPress={share} loading={sharing} disabled={sharing || linking} style={{ marginTop: 14, alignSelf: 'stretch' }} contentStyle={{ height: 48 }}>
          Share
        </Button>
        <Button onPress={() => router.back()} style={{ marginTop: 6 }}>
          Done
        </Button>
      </ScrollView>
      <Confetti burst={burst} />
    </View>
  );
}
