import { goBackOrJourney } from '../../../src/lib/goBack';
import { maybeAskForReview } from '../../../src/lib/askForReview';
import { JourneyGone } from '../../../src/ui/JourneyGone';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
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
import { formatDateRange, formatKm } from '../../../src/lib/format';
import { getTrip, type LocalTrip } from '../../../src/lib/localDb';
import { recapCaption, recapFacts } from '../../../src/lib/recapRules';
import { track } from '../../../src/lib/telemetry';
import { tripCoverPictures } from '../../../src/lib/tripCover';
import { useStoryCardMaker } from '../../../src/features/trip/useStoryCardMaker';
import type { CoverPoint } from '../../../src/lib/coverLayout';
import { CoverCollage } from '../../../src/ui/CoverCollage';
import { CoverPhoto } from '../../../src/ui/CoverPhoto';
import { daysSoFar } from '../../../src/lib/travelStats';
import { computeTripStats, type TripStats } from '../../../src/lib/tripStats';
import { useAppTheme } from '../../../src/theme';
import { Confetti } from '../../../src/ui/Confetti';
import { PictureText } from '../../../src/ui/PictureText';
import { coverArtFor } from '../../../src/ui/coverArt';
import { userMessage } from '../../../src/lib/userMessage';
import { usePageDimensions } from '../../../src/lib/pageWidth';

const LOGO = require('../../../assets/logo-mark.png');

/**
 * A journey as a story-shaped picture (9:16, the shape Instagram, WhatsApp and Snapchat stories use),
 * so nothing gets cropped: the cover photo fills the whole picture, the journey in numbers over it.
 * Money is never on it. With the link switched on, the journey's trip link goes with the picture as
 * its caption (and is copied, for Instagram, which drops captions on stories).
 */
export default function TripRecapScreen() {
  // celebrate=1: opened by "Complete & see recap", so the journey's end gets a burst of confetti.
  const { id, celebrate } = useLocalSearchParams<{ id: string; celebrate?: string }>();
  const { colors } = useAppTheme();
  const { width: screenWidth } = usePageDimensions();
  const frame = useRef<View>(null);
  const [trip, setTrip] = useState<LocalTrip | null>(null);
  const [stats, setStats] = useState<TripStats | null>(null);
  // The cover: one photo, or a collage (2 to 5 pictures).
  const [cover, setCover] = useState<string[]>([]);
  const [coverPoints, setCoverPoints] = useState<CoverPoint[]>([]);
  const [sharing, setSharing] = useState(false);
  const [linking, setLinking] = useState(false);
  // Whether the trip link goes with the picture. On by default once the journey has a link.
  const [withLink, setWithLink] = useState(false);
  const [burst, setBurst] = useState(0);
  // Set when the journey isn't on this phone ('missing') or couldn't be read ('failed').
  const [gone, setGone] = useState<'missing' | 'failed' | null>(null);
  const { user, offlineMode } = useAuth();
  const { ensureBackup } = useCloudBackup();
  const toast = useToast();
  // The wide card chats show for the trip link.
  const { maker, makeCard } = useStoryCardMaker();
  const [sendingLink, setSendingLink] = useState(false);

  useEffect(() => {
    (async () => {
      const t = await getTrip(id);
      if (!t) return setGone('missing');
      setTrip(t);
      setWithLink(t.visibility === 'link' && Boolean(t.share_id));
      setStats(await computeTripStats(t.id, t));
      if (celebrate === '1') setBurst(1);
      const pictures = await tripCoverPictures(t, 'share').catch(() => null);
      setCover(pictures?.uris ?? []);
      setCoverPoints(pictures?.points ?? []);
    })().catch(() => setGone('failed'));
  }, [id, celebrate]);

  // After the celebration of a journey just completed, Play's own rating card (once per install).
  const loaded = Boolean(trip);
  useEffect(() => {
    if (celebrate !== '1' || !loaded) return;
    const timer = setTimeout(() => void maybeAskForReview(), 4000);
    return () => clearTimeout(timer);
  }, [celebrate, loaded]);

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

  /**
   * The link alone, so chats show it as a wide card (a picture sent with it hides the card).
   * The card is made first, so the first chat already gets it.
   */
  const sendLink = async () => {
    if (!trip || !linkUrl) return;
    setSendingLink(true);
    try {
      await makeCard(trip);
      await Share.share({ message: `${trip.title} on Wayfare: the full journey, day by day.\n${linkUrl}`, title: trip.title });
      void track('recap_shared');
    } catch {
      // Closing the share sheet is fine.
    } finally {
      setSendingLink(false);
    }
  };

  if (gone) return <JourneyGone failed={gone === 'failed'} />;
  if (!trip || !stats) return <ActivityIndicator style={{ marginTop: 60 }} color={colors.primary} />;
  // Only the owner can make the link; it asks to sign in or back up first (the page reads the cloud copy).
  const canLink = !offlineMode && Boolean(user) && tripRole(trip) === 'owner' && !isEverydayTrip(trip);
  const facts = recapFacts({
    days: Math.max(daysSoFar(trip.starts_on, trip.ends_on, stats.lastEntryAt), 1),
    moments: stats.entryCount,
    photos: stats.photoCount,
    km: stats.distanceKm >= 0.5 ? formatKm(stats.distanceKm) : null,
  });
  // The preview is drawn at screen size; everything inside scales with its width.
  const W = Math.min(screenWidth - 96, 320);
  const s = W / 360;
  const place = [trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 16, alignItems: 'center', flexGrow: 1 }}>
        {/* The picture that gets shared: story-shaped (9:16) and full-bleed, so in an Instagram or
            WhatsApp story it fills the whole screen. The rounded corners are only on the preview
            (the outer view); the captured picture itself is square-cornered. */}
        <View style={{ width: W, height: (W * 16) / 9, borderRadius: 22 * s, overflow: 'hidden' }}>
          <View ref={frame} collapsable={false} style={{ width: W, height: (W * 16) / 9, backgroundColor: '#1b1218' }}>
            {cover.length >= 2 ? (
              <CoverCollage uris={cover} points={coverPoints} gap={3 * s} vertical />
            ) : cover[0] ? (
              <CoverPhoto uri={cover[0]} point={coverPoints[0]} />
            ) : (
              <Image source={coverArtFor(trip.trip_type, trip.id)} style={StyleSheet.absoluteFill} contentFit="cover" />
            )}
            {/* Dark fades top and bottom keep the white words readable on any photo. */}
            <LinearGradient colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 130 * s }} />
            <LinearGradient
              colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.88)']}
              locations={[0, 0.35, 1]}
              style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '62%' }}
            />
            <View style={{ position: 'absolute', top: 26 * s, left: 24 * s, flexDirection: 'row', alignItems: 'center', gap: 7 * s }}>
              <Image source={LOGO} style={{ width: 30 * s, height: 17 * s }} tintColor="#ffffff" contentFit="contain" />
              <PictureText style={{ color: '#fff', fontWeight: '800', fontSize: 15 * s }}>Wayfare</PictureText>
            </View>
            <View style={{ position: 'absolute', left: 24 * s, right: 24 * s, bottom: 30 * s }}>
              {place ? <PictureText style={{ color: '#ffffffd9', fontSize: 14 * s, marginBottom: 6 * s }} numberOfLines={1}>{place}</PictureText> : null}
              <PictureText style={{ color: '#fff', fontSize: 42 * s, lineHeight: 45 * s, fontWeight: '900', letterSpacing: -0.5 * s }} numberOfLines={3}>
                {trip.title}
              </PictureText>
              <View style={{ height: 1, backgroundColor: '#ffffff40', marginTop: 20 * s, marginBottom: 16 * s }} />
              <View style={{ flexDirection: 'row' }}>
                {facts.map(f => (
                  <View key={f.label} style={{ flex: 1 }}>
                    <PictureText style={{ fontSize: 28 * s, fontWeight: '900', color: '#fff' }} numberOfLines={1} adjustsFontSizeToFit>
                      {f.value}
                    </PictureText>
                    <PictureText style={{ fontSize: 12 * s, color: '#ffffffcc' }} numberOfLines={1}>{f.label}</PictureText>
                  </View>
                ))}
              </View>
              {stats.topMood ? (
                <PictureText style={{ color: '#ffffffd9', fontSize: 13 * s, marginTop: 14 * s }}>Mood of the trip: {stats.topMood}</PictureText>
              ) : null}
              <PictureText style={{ color: '#ffffffb3', fontSize: 12 * s, marginTop: 18 * s }}>Journaled on Wayfare</PictureText>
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
        {withLink && linkUrl ? (
          <>
            <Button mode="contained" icon="link-variant" onPress={() => void sendLink()} loading={sendingLink} disabled={sendingLink || sharing || linking} style={{ marginTop: 14, alignSelf: 'stretch' }} contentStyle={{ minHeight: 48 }}>
              Send link
            </Button>
            <Button mode="outlined" icon="share-variant" onPress={share} loading={sharing} disabled={sharing || linking || sendingLink} style={{ marginTop: 8, alignSelf: 'stretch' }} contentStyle={{ minHeight: 48 }}>
              Share story picture
            </Button>
            <Text style={{ color: colors.muted, fontSize: 13, marginTop: 8, textAlign: 'center' }}>
              Send link shows a wide card with your cover in chats. The story picture is for WhatsApp Status and Instagram stories.
            </Text>
          </>
        ) : (
          <Button mode="contained" icon="share-variant" onPress={share} loading={sharing} disabled={sharing || linking} style={{ marginTop: 14, alignSelf: 'stretch' }} contentStyle={{ minHeight: 48 }}>
            Share
          </Button>
        )}
        <Button onPress={() => goBackOrJourney(id)} style={{ marginTop: 6 }}>
          Done
        </Button>
      </ScrollView>
      <Confetti burst={burst} />
      {maker}
    </View>
  );
}
