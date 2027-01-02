import { router, Stack, useLocalSearchParams, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Image as ExpoImage } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tripTypeIcon } from '../../src/components/TripCard';
import { tripPlaceName } from '../../src/lib/places';
import { useAuth, useCanConnect, useSocial } from '../../src/context/AuthContext';
import { useSync } from '../../src/context/SyncContext';
import { isTrackedJourney } from '../../src/lib/journeyWrapped';
import { useCloudBackup } from '../../src/features/sync/useCloudBackup';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteTripAndLink, shareTripStory, stopTripStory } from '../../src/lib/shareTrip';
import { flushStoryStops } from '../../src/lib/storyStops';
import { isStopPending, listPendingStops } from '../../src/lib/storyStopQueue';
import { sharedMessage, stopMessage } from '../../src/lib/storyLink';
import { unsavedNotice } from '../../src/lib/unsavedChanges';
import { clearUnsavedCopy, getUnsavedCopy } from '../../src/lib/unsavedChangesStore';
import type { UnsavedCopy } from '../../src/lib/unsavedChanges';
import { useToast } from '../../src/context/ToastContext';
import { loadPins, setPinned } from '../../src/lib/pins';
import { datesUpToDate } from '../../src/lib/tripDates';
import { BudgetTab } from '../../src/features/trip/BudgetTab';
import { CrewTab } from '../../src/features/trip/CrewTab';
import { TripCrew } from '../../src/features/trip/TripCrew';
import { COVER_GAP, nameInBar, TRIP_BAR } from '../../src/features/trip/tripBar';
import { TripTopBar } from '../../src/features/trip/TripTopBar';
import { cachedCrew, canEditTrip, isPartnerTrip, isSharedTrip, leaveTrip, loadCrew, personName, tripRole, type CrewPerson } from '../../src/lib/crew';
import { isEverydayTrip } from '../../src/lib/everydayMemories';
import { Glass } from '../../src/ui/Glass';
import type { CoverPoint } from '../../src/lib/coverLayout';
import { saveGalleryCover, tripCoverPictures } from '../../src/lib/tripCover';
import { useStoryCardMaker } from '../../src/features/trip/useStoryCardMaker';
import { JournalTab } from '../../src/features/trip/JournalTab';
import { NotesTab } from '../../src/features/trip/NotesTab';
import { PlanTab } from '../../src/features/trip/PlanTab';
import { RouteTab } from '../../src/features/trip/RouteTab';
import { addTripToCalendar } from '../../src/lib/phoneLinks';
import { daysUntil, formatDateRange, unbrokenDates, formatKm, tripPhase } from '../../src/lib/format';
import { lastDayOf } from '../../src/lib/whenRules';
import { isCollectionJourney } from '../../src/lib/tripList';
import { getTrip, updateTrip, type LocalTrip } from '../../src/lib/localDb';
import { persistCoverPhoto } from '../../src/lib/media';
import { pickPhotos } from '../../src/features/trip/photoPicker';
import { TripCover } from '../../src/ui/TripCover';
import { coverArtFor } from '../../src/ui/coverArt';
import { getActiveTrackingTripId, stopTripTracking } from '../../src/lib/locationTask';
import { takeRecordPass } from '../../src/lib/recordPass';
import { pushTripNow } from '../../src/lib/sync';
import { computeTripStats, type TripStats } from '../../src/lib/tripStats';
import { explainVerified } from '../../src/ui/Verified';
import { useAppTheme } from '../../src/theme';
import { Icon } from '../../src/ui/Icon';
import { useDiscardGuard } from '../../src/ui/useDiscardGuard';
import { Pill } from '../../src/ui/Pill';
import { Screen } from '../../src/ui/Screen';
import { Sheet, SheetActions, type SheetAction } from '../../src/ui/Sheet';
import { TabStrip, type TabItem } from '../../src/ui/TabStrip';
import { CREW_ENABLED, PARTNERS_ENABLED, SOCIAL_ENABLED } from '../../src/lib/features';
import { TripPartnersSheet } from '../../src/features/trip/TripPartnersSheet';
import { facesFor } from '../../src/lib/partnerFaces';
import { partnerLineOn, takeOutMoment } from '../../src/lib/tripPartners';
import { BudgetBar } from '../../src/ui/BudgetBar';
import { useRates } from '../../src/ui/useRates';
import { splitSpend } from '../../src/lib/currencyMath';
import { userMessage } from '../../src/lib/userMessage';
import { goBackOrHome } from '../../src/lib/goBack';
import { DEVICE } from '../../src/lib/device';

type Tab = 'journal' | 'plan' | 'pack' | 'budget' | 'route' | 'crew';

const ALL_TABS: TabItem<Tab>[] = [
  { value: 'journal', label: 'Journal', icon: 'notebook-outline' },
  { value: 'route', label: 'Route', icon: 'map-marker-path' },
  { value: 'budget', label: 'Budget', icon: 'wallet-outline' },
  // Notes took Pack's place; the packing list is a card inside it (the value stays 'pack' for old links).
  { value: 'pack', label: 'Notes', icon: 'note-text-outline' },
  { value: 'plan', label: 'Plan', icon: 'calendar-text-outline' },
  { value: 'crew', label: 'Crew', icon: 'account-group-outline' },
];

/** A round glass button on the cover. */
function CoverButton({ icon, label, onPress, badge }: { icon: string; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <Glass variant="media" interactive radius={20} style={{ height: 40, minWidth: 40, paddingHorizontal: badge ? 10 : 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        <Icon name={icon} size={20} color="#fff" />
        {badge ? <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{badge}</Text> : null}
      </Glass>
    </Pressable>
  );
}

const PARTNERS_HINT = 'Partners add their moments from their own Wayfare';

export default function TripDetailScreen() {
  const params = useLocalSearchParams<{ id: string; tab?: string; start?: string; open?: string }>();
  // From a shortcut or widget: open ready to write a moment, or recording a voice note (never from a link).
  const [startRequest] = useState(() =>
    params.start === 'compose' || (params.start === 'record' && takeRecordPass(String(params.id))) ? { kind: params.start as 'compose' | 'record', at: Date.now() } : undefined
  );
  const tripId = String(params.id);
  const { colors } = useAppTheme();
  const { user, profile, offlineMode } = useAuth();
  const { cloudOn, ensureBackup } = useCloudBackup();
  const canConnect = useCanConnect();
  const social = useSocial();
  const rates = useRates();
  const { refreshPending, syncNow, lastSyncAt } = useSync();
  const toast = useToast();
  const [coverBusy, setCoverBusy] = useState(false);
  const [trip, setTrip] = useState<LocalTrip | null | undefined>(undefined);
  const [stats, setStats] = useState<TripStats | null>(null);
  const [tab, setTab] = useState<Tab>(ALL_TABS.some(t => t.value === params.tab) ? (params.tab as Tab) : 'journal');
  const [menu, setMenu] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Trip Partners: from Share, or from the people count on the cover.
  const [partnersOpen, setPartnersOpen] = useState(false);
  const [partnerLine, setPartnerLine] = useState(true);
  const [crew, setCrew] = useState<CrewPerson[]>([]);
  const [coverUri, setCoverUri] = useState<string | null>(null);
  // The cover's pictures when it is a collage.
  const [coverUris, setCoverUris] = useState<string[] | null>(null);
  const [coverPoints, setCoverPoints] = useState<CoverPoint[]>([]);
  const insets = useSafeAreaInsets();
  // The bar at the top takes the journey's name over once it has scrolled off the cover.
  const [nameUp, setNameUp] = useState(false);
  // Where the cover's words begin, and where the name ends among them.
  const wordsY = useRef(0);
  const nameEnd = useRef(0);
  // Changes made offline that the server refused after the owner made you a viewer.
  const [unsaved, setUnsaved] = useState<UnsavedCopy | null>(null);
  // A trip link turned off here that the server hasn't confirmed yet: it may still open.
  const [stopPending, setStopPending] = useState(false);
  // The journal hands over its "load more"; scrolling near the bottom calls it.
  const loadMoreRef = useRef<(() => void) | null>(null);
  const pageRef = useRef<ScrollView | null>(null);
  const journalY = useRef(0);
  // A trip link is being made: a second tap must not make another.
  const linking = useRef(false);
  // The moments and photos pills on the cover open the journal as a list or as a photo grid.
  const [journalView, setJournalView] = useState<{ grid: boolean; at: number } | undefined>(undefined);
  const [pinned, setPinnedState] = useState(false);
  const pinOwner = user?.id ?? 'guest';
  const registerLoadMore = useCallback((fn: () => void) => {
    loadMoreRef.current = fn;
  }, []);

  // "This journey is over": said when the page is opened or come back to. What is added may make it so (its dates follow what
  // is in it), and a card coming in above the moment box would push away what a finger is about to touch.
  const [over, setOver] = useState(false);
  const arriving = useRef(false);

  const load = useCallback(async () => {
    const found = await getTrip(tripId);
    // Its dates may have moved on by themselves (what a Trip Partner added, or two days without anything new).
    const t = found && (await datesUpToDate(found, (await getActiveTrackingTripId().catch(() => null)) === tripId));
    const past = Boolean(t && tripPhase(t.starts_on, t.ends_on) === 'past');
    if (arriving.current || !past) setOver(past);
    arriving.current = false;
    setTrip(t);
    if (t) {
      setStats(await computeTripStats(tripId, t));
      const pictures = await tripCoverPictures(t).catch(() => null);
      setCoverUri(pictures?.uris[0] ?? null);
      setCoverPoints(pictures?.points ?? []);
      setCoverUris(pictures && pictures.uris.length >= 2 ? pictures.uris : null);
    }
    setUnsaved(await getUnsavedCopy(tripId).catch(() => null));
    setStopPending(isStopPending(await listPendingStops(AsyncStorage).catch(() => []), tripId));
    setPinnedState((await loadPins(pinOwner).catch(() => [] as string[])).includes(tripId));
    refreshPending();
  }, [tripId, refreshPending, pinOwner]);

  /** Tap the moments pill (list) or the photos pill (grid) on the cover: open the journal that way. */
  const openJournal = (grid: boolean) => {
    setTab('journal');
    setJournalView({ grid, at: Date.now() });
    setTimeout(() => pageRef.current?.scrollTo({ y: Math.max(0, journalY.current - 8 - insets.top - TRIP_BAR), animated: true }), 60);
  };

  const togglePin = async () => {
    if (!trip) return;
    const next = !pinned;
    try {
      await setPinned(pinOwner, trip.id, next);
      setPinnedState(next);
      toast(next ? 'Pinned to the top of your journeys' : 'Unpinned');
    } catch {
      toast('Could not change the pin. Try again.');
    }
  };

  // Names for moments written by other people in a shared journey (last known list works offline).
  const shared = trip ? isSharedTrip(trip) : false;
  useEffect(() => {
    if (!shared) return;
    let alive = true;
    cachedCrew(tripId).then(list => alive && list.length && setCrew(list));
    if (canConnect) loadCrew(tripId).then(list => alive && setCrew(list)).catch(() => undefined);
    return () => {
      alive = false;
    };
    // crew_count: someone joined or left while the page was open.
  }, [shared, tripId, canConnect, trip?.crew_count]);

  useFocusEffect(
    useCallback(() => {
      arriving.current = true;
      load();
      if (PARTNERS_ENABLED) void partnerLineOn(tripId).then(setPartnerLine);
    }, [load, tripId])
  );

  // A backup that ends while the page is open may have brought other people's moments, or taken the journey away.
  const shownSync = useRef(lastSyncAt);
  useEffect(() => {
    if (lastSyncAt === shownSync.current) return;
    shownSync.current = lastSyncAt;
    void load();
  }, [lastSyncAt, load]);

  // A moment still being written (words, photos, voice notes or money not yet saved): leaving the
  // journey asks first, as Edit moment does. Switching tabs keeps it (the journal stays mounted).
  const [journalDraft, setJournalDraft] = useState(false);
  const leaveScreen = useDiscardGuard(journalDraft);
  // "Complete & see recap": one tap at a time (a quick second tap opened the recap twice).
  const [completing, setCompleting] = useState(false);
  const completingRef = useRef(false);
  // The wide card chats show for the trip link: kept in step with the cover, title and photos, by
  // the owner's phone, while the link is on (it only redraws when something on it changed).
  const { maker: cardMaker, makeCard } = useStoryCardMaker();
  const photoCount = stats?.photoCount;
  useEffect(() => {
    if (!trip || !user || offlineMode || trip.visibility !== 'link' || !trip.share_id || trip.owner_id) return;
    void makeCard(trip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip?.share_id, trip?.visibility, trip?.updated_at, trip?.cover_uri, trip?.cover_layout, photoCount, user?.id, offlineMode, makeCard]);

  const underBar = { paddingTop: insets.top + TRIP_BAR + COVER_GAP };
  if (!trip) {
    return (
      <View style={{ flex: 1 }}>
        <Screen contentStyle={underBar}>
          {trip === undefined ? <ActivityIndicator style={{ marginTop: 24 }} /> : <Text variant="titleMedium">This journey is no longer on this device.</Text>}
        </Screen>
        <TripTopBar title="" showName={false} />
      </View>
    );
  }

  // Recorded with the app: its route makes a "journey wrapped" story.
  const tracked = Boolean(stats && isTrackedJourney(stats));
  const role = tripRole(trip);
  const canEdit = canEditTrip(trip);
  const everyday = isEverydayTrip(trip);
  // Members only look, so no route recording; the everyday journal is never shared.
  // A Trip Partner sees the journal only: the route, budget, notes and plan stay the owner's.
  const partner = isPartnerTrip(trip);
  const tabs = partner
    ? ALL_TABS.filter(t => t.value === 'journal')
    : ALL_TABS.filter(t => !(t.value === 'route' && !canEdit) && !(t.value === 'crew' && (everyday || !CREW_ENABLED)));
  // Initials badges on moments, and whose moments the owner may take out (Trip Partners').
  const faces = PARTNERS_ENABLED && shared ? facesFor(crew) : undefined;
  const partnerIds = crew.filter(p => p.role === 'partner').map(p => p.user_id);
  // Anyone's who isn't crew: also someone's who is no longer in the trip.
  const canTakeOut = (authorId: string) => !crew.some(p => p.user_id === authorId && (p.role === 'admin' || p.role === 'member'));
  const takeOut = (entryId: string) =>
    Alert.alert('Take this moment out?', 'It moves to its writer\u2019s own journal. Only they can change it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Take out',
        style: 'destructive',
        onPress: () =>
          takeOutMoment(entryId).then(
            () => {
              toast('Taken out of the trip. It\u2019s in their own journal now.');
              void syncNow().then(() => load());
            },
            e => toast(userMessage(e, 'Could not take it out. Try again when you have signal.'))
          ),
      },
    ]);
  const journalShown = tab === 'journal' || !tabs.some(t => t.value === tab);
  const crewNames: Record<string, string> = Object.fromEntries(crew.map(p => [p.user_id, p.username ? `@${p.username}` : personName(p)]));
  // Budget: crew members by name, and every name that means the viewer.
  const authorNames: Record<string, string> = Object.fromEntries(crew.map(p => [p.user_id, personName(p)]));
  const myNames = [profile?.display_name?.split(' ')[0] ?? '', profile?.display_name ?? '', profile?.username ?? ''].filter(Boolean);
  const phase = tripPhase(trip.starts_on, trip.ends_on);
  const until = daysUntil(trip.starts_on);

  const changeCover = async () => {
    if (coverBusy) return;
    try {
      const [photo] = await pickPhotos(false, () => setCoverBusy(true));
      if (!photo) return;
      await saveGalleryCover(trip.id, await persistCoverPhoto(photo.uri, photo));
      await load();
      toast(`Cover photo set. It stays on this ${DEVICE} (your moments and their photos are backed up).`);
    } catch (e) {
      toast(userMessage(e, 'Could not change the cover photo'));
    } finally {
      setCoverBusy(false);
    }
  };

  const markComplete = async (done: boolean) => {
    // Ending an open-ended journey fixes its last day: today, or for an old one its last moment's.
    const closeEnd = done && trip.starts_on && !trip.ends_on ? { ends_on: lastDayOf(trip.starts_on, stats?.lastEntryAt) } : {};
    try {
      await updateTrip(trip.id, { status: done ? 'completed' : 'active', ...closeEnd });
    } catch (e) {
      toast(userMessage(e, done ? 'Could not complete the journey' : 'Could not reopen the journey'));
      return;
    }
    if (done && (await getActiveTrackingTripId().catch(() => null)) === trip.id) await stopTripTracking().catch(() => undefined);
    await load();
    if (!done) {
      toast('Journey reopened');
    } else if (social) {
      toast('Journey complete! 🎉', { label: 'Share it', onPress: () => router.push({ pathname: '/post/new', params: { tripId: trip.id, kind: 'trip' } }) });
    } else {
      const recap = tracked ? `/trip/wrapped/${trip.id}?celebrate=1` : `/trip/recap/${trip.id}?celebrate=1`;
      toast('Journey complete! 🎉', { label: 'See recap', onPress: () => router.push(recap as never) });
    }
  };

  const remove = () =>
    Alert.alert('Delete journey?', shared
      ? partnerIds.length
        ? 'This deletes it for your Trip Partners too: its journal, photos, plan, expenses and route. What they wrote moves to their own journal.'
        : 'This deletes it for everyone in the crew too: its journal, photos, plan, expenses and route.'
      : user && cloudOn === false
        ? `This deletes its journal, photos, plan, expenses and route from this ${DEVICE}. Cloud backup is off: a copy you backed up earlier stays in your account until you turn backup on again.`
        : 'This deletes its journal, photos, plan, expenses and route on all your devices.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            if ((await getActiveTrackingTripId()) === trip.id) await stopTripTracking();
            await deleteTripAndLink(trip, user?.id ?? null);
            leaveScreen(goBackOrHome);
          } catch (e) {
            toast(userMessage(e, 'Could not delete the journey'));
          }
        },
      },
    ]);

  const leave = () =>
    Alert.alert('Leave this journey?', 'It disappears from your phone. Moments you added stay in the journey.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          try {
            if (user) await leaveTrip(trip.id, user.id);
            leaveScreen(goBackOrHome);
          } catch (e) {
            toast(userMessage(e, 'Could not leave the journey'));
          }
        },
      },
    ]);

  // Story link for family: owner only. The page reads the cloud copy, so it asks to sign in or back up first.
  const canLink = role === 'owner' && !everyday && !offlineMode;
  const linkOn = trip.visibility === 'link';

  const sendLink = async () => {
    if (linking.current) return;
    // A guest gets the sign-in question from ensureBackup (it was skipped before, so the sheet just closed).
    if (!(await ensureBackup({ title: 'Back up to share a link?', body: 'A trip link reads this journey from the cloud, so cloud backup needs to be on. Your journeys, moments, photos and routes are then saved privately to your account. You can turn backup off in Settings.', yes: 'Back up and share' })) || !user) return;
    const go = async () => {
      if (linking.current) return;
      linking.current = true;
      // The moments go up first, so on a slow connection the share sheet takes some seconds.
      toast('Getting the link ready…');
      try {
        const note = sharedMessage((await shareTripStory(trip, user.id, { beforeShare: makeCard })).pendingUploads);
        if (note) toast(note);
      } catch (e) {
        Alert.alert('Link not shared', userMessage(e, 'Could not share the link'));
      } finally {
        linking.current = false;
        load();
      }
    };
    if (linkOn) return void go();
    Alert.alert(
      'Make a trip link?',
      'Anyone with the link can read this journey\u2019s moments, photos, moods and place names, day by day, without the app. They can read it, not change it. Money, routes, weather and voice notes stay private. You can turn the link off any time; turning it on again makes a new link.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Make link', onPress: () => void go() }]
    );
  };

  /** Partners read and write the cloud copy, so the owner's journey has to be there first. */
  const openPartners = async () => {
    if (role === 'owner') {
      if (!(await ensureBackup({ title: 'Back up to add Trip Partners?', body: 'Partners see this journey through the cloud, so cloud backup needs to be on. Your journeys, moments, photos and routes are then saved privately to your account. You can turn backup off in Settings.', yes: 'Back up and go on' })) || !user) return;
      if (trip.sync_status !== 'synced') {
        try {
          await pushTripNow(user.id, trip.id);
        } catch (e) {
          toast(userMessage(e, 'Could not reach the cloud. Try again when you have signal.'));
          return;
        }
      }
    }
    // The sheet this was tapped in closes first.
    setTimeout(() => setPartnersOpen(true), 250);
  };

  const turnOffLink = () => {
    if (!user) return;
    Alert.alert('Turn off the trip link?', 'The link stops working for everyone who has it. You can make a new one later.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Turn off',
        style: 'destructive',
        onPress: () =>
          stopTripStory(trip, user.id)
            .then(outcome => {
              load();
              Alert.alert(outcome === 'stopped' ? 'Trip link turned off' : 'Still shared until online', stopMessage(outcome));
            })
            .catch(() => toast('Could not turn off the link. Try again.')),
      },
    ]);
  };

  const retryStop = async () => {
    if (!user) return;
    await flushStoryStops(user.id).catch(() => 0);
    const still = isStopPending(await listPendingStops(AsyncStorage).catch(() => []), trip.id);
    setStopPending(still);
    Alert.alert(still ? 'Still shared until online' : 'Trip link turned off', stopMessage(still ? 'pending' : 'stopped'));
  };

  // Trip Partners is offered without an account too, and then asks to sign in: a row that isn't there explains nothing.
  const canPartner = PARTNERS_ENABLED && role === 'owner' && !everyday && !offlineMode;

  // What the Share sheet offers. Each closes the sheet first, then does its thing.
  const shareActions: SheetAction[] = [
    ...(canLink
      ? [
          linkOn
            ? { icon: 'link-variant', label: 'Send the trip link', hint: 'The link is on. Family and friends read it in a browser.', onPress: () => { setShareOpen(false); void sendLink(); } }
            : { icon: 'link-variant', label: 'Make a trip link', hint: 'Family and friends read it in a browser. Money stays private.', onPress: () => { setShareOpen(false); void sendLink(); } },
        ]
      : []),
    ...(canPartner
      ? [{ icon: 'account-multiple-plus-outline', label: 'Trip Partners', hint: PARTNERS_HINT, onPress: () => { setShareOpen(false); void openPartners(); } }]
      : []),
    { icon: 'image-outline', label: 'Recap picture', hint: 'Story-shaped, for Instagram or WhatsApp', onPress: () => { setShareOpen(false); router.push(`/trip/recap/${trip.id}` as never); } },
    ...(social
      ? [{ icon: 'account-multiple-outline', label: 'Post to your feed', hint: 'Friends on Wayfare see it', onPress: () => { setShareOpen(false); router.push({ pathname: '/post/new', params: { tripId: trip.id, kind: 'trip' } }); } }]
      : []),
    ...(canLink && user && !linkOn && stopPending
      ? [{ icon: 'link-variant-off', label: 'Old link still shared', hint: 'It stops as soon as Wayfare is online. Tap to try now.', onPress: () => { setShareOpen(false); void retryStop(); } }]
      : []),
    ...(canLink && user && linkOn
      ? [{ icon: 'link-variant-off', label: 'Turn off the trip link', hint: 'The link stops working for everyone', danger: true, onPress: () => { setShareOpen(false); turnOffLink(); } }]
      : []),
  ];

  // Where the journey stands, in words: on the cover and at the top of the options sheet.
  const statusLabel =
    trip.status === 'completed'
      ? 'Completed'
      : isCollectionJourney(trip) && phase !== 'past'
        ? 'Collection'
        : phase === 'upcoming' && until != null
          ? `In ${until} day${until === 1 ? '' : 's'}`
          : phase === 'ongoing'
            ? 'On the road'
            : phase === 'past'
              ? 'Past'
              : 'Planning';

  // The ⋯ sheet: three big buttons for what people do most, a short list for the rest, then delete.
  const closeMenuThen = (fn: () => void) => () => { setMenu(false); fn(); };
  const menuTiles = [
    { icon: 'share-variant-outline', label: 'Share', onPress: closeMenuThen(() => setTimeout(() => setShareOpen(true), 250)) },
    ...(canEdit ? [{ icon: 'pencil-outline', label: 'Edit', onPress: closeMenuThen(() => router.push(`/trip/edit/${trip.id}`)) }] : []),
    { icon: pinned ? 'pin-off-outline' : 'pin-outline', label: pinned ? 'Unpin' : 'Pin', onPress: closeMenuThen(() => void togglePin()) },
  ];
  const menuRows: SheetAction[] = [
    ...(canPartner ? [{ icon: 'account-multiple-plus-outline', label: 'Trip Partners', hint: PARTNERS_HINT, onPress: closeMenuThen(() => void openPartners()) }] : []),
    ...(tracked ? [{ icon: 'creation-outline', label: 'Journey wrapped', hint: 'Your journey as a story', onPress: closeMenuThen(() => router.push(`/trip/wrapped/${trip.id}` as never)) }] : []),
    // Only for a journey still to come: a past one has no use in the calendar.
    ...(!everyday && trip.starts_on && phase === 'upcoming'
      ? [{
          icon: 'calendar-plus',
          label: 'Add to calendar',
          onPress: closeMenuThen(() => {
            addTripToCalendar(trip)
              .then(opened => { if (!opened) toast('Calendar access is off. Turn it on in Settings → Wayfare to add journeys.'); })
              .catch(() => toast('Could not open your calendar app'));
          }),
        }]
      : []),
    canEdit
      ? { icon: 'image-edit-outline', label: 'Cover picture', hint: 'Choose it, or move it so faces show', onPress: closeMenuThen(() => router.push(`/trip/cover/${trip.id}`)) }
      : { icon: 'image-edit-outline', label: trip.cover_uri ? 'Change cover photo' : 'Add cover photo', onPress: closeMenuThen(() => void changeCover()) },
    ...(canEdit
      ? [trip.status === 'completed'
          ? { icon: 'restore', label: 'Reopen journey', hint: 'Add more moments', onPress: closeMenuThen(() => markComplete(false)) }
          : { icon: 'flag-checkered', label: trip.starts_on && !trip.ends_on ? 'End journey (back home)' : 'Mark complete', onPress: closeMenuThen(() => markComplete(true)) }]
      : []),
  ];
  const menuEnd: SheetAction = role === 'owner'
    ? { icon: 'delete-outline', label: 'Delete journey', danger: true, onPress: closeMenuThen(remove) }
    : partner
      ? { icon: 'exit-run', label: 'Leave trip', hint: 'You choose what happens to your moments', danger: true, onPress: closeMenuThen(() => setTimeout(() => setPartnersOpen(true), 250)) }
      : { icon: 'exit-run', label: 'Leave journey', danger: true, onPress: closeMenuThen(leave) };

  const spend = stats ? splitSpend(stats.spendByCurrency, trip.currency || 'INR', rates?.rates ?? null) : { total: 0, pending: [] };

  return (
    <View style={{ flex: 1 }}>
    <Screen
      scrollRef={pageRef}
      contentStyle={underBar}
      onScrollY={y => setNameUp(nameInBar(y, nameEnd.current && wordsY.current + nameEnd.current))}
      onEndReached={() => (tab === 'journal' ? loadMoreRef.current?.() : undefined)}
    >
      <Stack.Screen options={{ title: trip.title }} />
      <TripCover
        glass
        ownShade
        busy={coverBusy ? 'Adding the photo…' : null}
        uri={coverUri}
        uris={coverUris}
        points={coverPoints}
        art={coverArtFor(trip.trip_type, trip.id)}
        gradient={[colors.heroStart, colors.heroEnd]}
        style={{ borderRadius: 22, minHeight: coverUri || coverUris?.length ? 210 : undefined }}
      >
        {/* The words stand at the bottom, on a shade of their own that begins above them. Only the first, short line may stand
            beside the round buttons; the name always begins under them, however many lines it takes. */}
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']} style={{ flexGrow: 1, minHeight: 36 }} />
        <View style={{ paddingHorizontal: 16, paddingBottom: 16 }} onLayout={e => { wordsY.current = e.nativeEvent.layout.y; }}>
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.78)']} style={StyleSheet.absoluteFill} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: everyday || !CREW_ENABLED ? 48 : 104 }}>
            <Icon name={tripTypeIcon(trip.trip_type)} size={16} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700', letterSpacing: 0.2, flexShrink: 1 }}>{statusLabel}</Text>
          </View>
          <Text
            variant="headlineSmall"
            style={{ color: '#fff', fontWeight: '900', marginTop: 3 }}
            numberOfLines={2}
            onLayout={e => { nameEnd.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height; }}
          >
            {trip.title}
          </Text>
          {trip.owner_id && trip.owner_name ? (
            <Text style={{ color: '#ffffffcc', fontSize: 13, marginTop: 2 }}>
              Shared by {trip.owner_name} · you're {role === 'admin' ? 'an admin' : role === 'partner' ? 'a Trip Partner' : 'a member'}
            </Text>
          ) : null}
          <Text
            style={{ color: '#ffffffe6', marginTop: 2 }}
            onPress={social && trip.place_key ? () => router.push(`/place/${trip.place_key}`) : undefined}
          >
            {[tripPlaceName(trip), unbrokenDates(formatDateRange(trip.starts_on, trip.ends_on))].filter(Boolean).join(' · ') || 'Add a destination'}
            {social && trip.place_key ? '  ›' : ''}
          </Text>
        {stats ? (
          // Counts and money float straight on the cover photo.
          <View style={{ marginTop: 14 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {/* Moments carry the app's own mark, in the same white as the other pills. */}
            <Pressable
              onPress={() => openJournal(false)}
              accessibilityRole="button"
              accessibilityLabel={`${stats.entryCount} ${stats.entryCount === 1 ? 'moment' : 'moments'}`}
              accessibilityHint="Opens the moments"
              hitSlop={6}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: pressed ? '#ffffff40' : '#ffffff26' })}
            >
              <ExpoImage source={require('../../assets/logo-mark.png')} style={{ width: 22, height: 13 }} tintColor="#fff" contentFit="contain" />
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13 }}>{`${stats.entryCount} ${stats.entryCount === 1 ? 'moment' : 'moments'}`}</Text>
            </Pressable>
            {stats.photoCount ? (
              <Pressable onPress={() => openJournal(true)} accessibilityRole="button" accessibilityLabel={`${stats.photoCount} ${stats.photoCount === 1 ? 'photo' : 'photos'}`} accessibilityHint="Opens all photos as a grid" hitSlop={6}>
                <Pill icon="camera-outline" label={`${stats.photoCount}`} color="#fff" background="#ffffff26" />
              </Pressable>
            ) : null}
            {/* Who's in the trip: opens Trip Partners. */}
            {PARTNERS_ENABLED && shared && !everyday ? (
              <Pressable onPress={() => setPartnersOpen(true)} accessibilityRole="button" accessibilityLabel={`${trip.crew_count ?? 0} people in this trip`} accessibilityHint="Opens Trip Partners" hitSlop={6}>
                <Pill icon="account-multiple-outline" label={`${trip.crew_count ?? 0}`} color="#fff" background="#ffffff26" />
              </Pressable>
            ) : null}
            {stats.distanceKm >= 0.1 ? <Pill icon="map-marker-path" label={formatKm(stats.distanceKm)} color="#fff" background="#ffffff26" /> : null}
            {/* GPS saw this journey (a moment pinned there, or a recorded route). Tap: what it means. */}
            {stats.gpsVerified ? (
              <Pressable onPress={explainVerified} accessibilityRole="button" accessibilityLabel="Verified with GPS" accessibilityHint="Explains what verified means" hitSlop={6}>
                <Pill icon="check-decagram" label="Verified" color="#fff" background="#ffffff26" />
              </Pressable>
            ) : null}
            {social && trip.open_to_meet ? <Pill icon="account-group" label="Open to meet" color="#fff" background="#ffffff26" /> : null}
          </View>
            {partner ? null : <BudgetBar
              compact
              spent={spend.total}
              unconverted={spend.pending}
              budget={trip.budget_total}
              currency={trip.currency || 'INR'}
              onAddBudget={canEdit ? () => router.push(`/trip/edit/${trip.id}`) : undefined}
            />}
          </View>
        ) : null}
        </View>
        <View style={{ position: 'absolute', top: 14, right: 14, flexDirection: 'row', gap: 8 }}>
          {everyday || !CREW_ENABLED ? null : (
            <CoverButton
              icon={shared ? 'account-group' : 'account-plus-outline'}
              label={shared ? `Crew, ${trip.crew_count} people` : 'Add crew'}
              badge={shared ? trip.crew_count ?? undefined : undefined}
              onPress={() => setTab('crew')}
            />
          )}
          <CoverButton icon="dots-horizontal" label="Journey options" onPress={() => setMenu(true)} />
        </View>
      </TripCover>

      {/* The journey's dates are over: wrap it up, and share the recap. */}
      {!everyday && canEdit && trip.status !== 'completed' && over ? (
        <View style={{ marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: colors.primaryContainer }}>
          <Text style={{ fontWeight: '800', fontSize: 16, color: colors.onPrimaryContainer }}>This journey is over 🎉</Text>
          <Text style={{ color: colors.onPrimaryContainer, marginTop: 2 }}>{tracked ? 'Mark it complete and see your journey wrapped.' : 'Mark it complete and share a recap of it.'}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button
              mode="contained"
              compact
              disabled={completing}
              loading={completing}
              onPress={async () => {
                if (completingRef.current) return;
                completingRef.current = true;
                setCompleting(true);
                try {
                  const next = await updateTrip(trip.id, { status: 'completed' });
                  if (next) setTrip(next);
                  // Same as "Mark complete" in the menu: a finished journey stops recording its route.
                  if ((await getActiveTrackingTripId().catch(() => null)) === trip.id) await stopTripTracking().catch(() => undefined);
                  refreshPending();
                  // A journey tracked with the app gets its wrapped story; others the recap picture.
                  router.push((tracked ? `/trip/wrapped/${trip.id}?celebrate=1` : `/trip/recap/${trip.id}?celebrate=1`) as never);
                } catch (e) {
                  toast(userMessage(e, 'Could not complete the journey. Try again.'));
                } finally {
                  completingRef.current = false;
                  setCompleting(false);
                }
              }}
            >
              {tracked ? 'Complete & see wrapped' : 'Complete & see recap'}
            </Button>
            <Button compact onPress={() => router.push(`/trip/recap/${trip.id}` as never)}>
              Just the recap
            </Button>
          </View>
        </View>
      ) : null}

      {unsaved ? (
        <View style={{ marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: colors.errorContainer }}>
          <Text style={{ color: colors.onErrorContainer }}>{unsavedNotice(unsaved.count)}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            {unsaved.text ? (
              <Button
                mode="contained-tonal"
                compact
                icon="content-copy"
                onPress={async () => {
                  await Clipboard.setStringAsync(unsaved.text);
                  toast('Copied. Paste it anywhere to keep it.');
                }}
              >
                Copy my words
              </Button>
            ) : null}
            <Button
              compact
              onPress={async () => {
                await clearUnsavedCopy(trip.id);
                setUnsaved(null);
              }}
            >
              Dismiss
            </Button>
          </View>
        </View>
      ) : null}

      <View style={{ marginVertical: 14 }}>
        {/* Crew opens from the person button on the cover; its tab shows only while you're on it. */}
        <TabStrip tabs={tabs.filter(t => t.value !== 'crew' || tab === 'crew')} value={tabs.some(t => t.value === tab) ? tab : 'journal'} onChange={setTab} />
      </View>

      {/* The journal stays mounted while another tab is open (only hidden), so a moment being written
          (its words, photos, voice notes and money) is still there when you come back. */}
      <View
        style={journalShown ? undefined : { display: 'none' }}
        onLayout={e => {
          if (journalShown) journalY.current = e.nativeEvent.layout.y;
        }}
      >
          <JournalTab
            trip={trip}
            active={journalShown}
            onDraftChange={setJournalDraft}
            onChanged={load}
            viewRequest={journalView}
            startRequest={startRequest}
            crewNames={crewNames}
            faces={faces}
            myId={user?.id ?? null}
            partnerIds={role === 'owner' ? partnerIds : undefined}
            canTakeOut={PARTNERS_ENABLED && role === 'owner' && !everyday ? canTakeOut : undefined}
            onTakeOut={takeOut}
            partnerLine={PARTNERS_ENABLED && role === 'owner' && partnerLine}
            registerLoadMore={registerLoadMore}
            onJumpTo={y => pageRef.current?.scrollTo({ y: Math.max(0, journalY.current + y - 8 - insets.top - TRIP_BAR), animated: true })}
          />
      </View>
      {tab === 'plan' ? <PlanTab trip={trip} onChanged={load} readOnly={!canEdit} /> : null}
      {tab === 'pack' ? <NotesTab trip={trip} onChanged={load} openPacking={params.open === 'packing'} packed={stats?.packingDone ?? 0} packTotal={stats?.packingTotal ?? 0} /> : null}
      {tab === 'budget' ? <BudgetTab trip={trip} onChanged={load} readOnly={!canEdit} authorNames={authorNames} myNames={myNames} /> : null}
      {tab === 'route' && canEdit ? <RouteTab trip={trip} onChanged={load} /> : null}
      {tab === 'crew' && !everyday && CREW_ENABLED ? (
        <>
          <TripCrew trip={trip} onChanged={load} onCrew={setCrew} />
          {SOCIAL_ENABLED ? <CrewTab trip={trip} onChanged={load} /> : null}
        </>
      ) : null}
      <Sheet visible={menu} onDismiss={() => setMenu(false)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          {coverUri ? (
            <ExpoImage source={{ uri: coverUri }} style={{ width: 48, height: 48, borderRadius: 14 }} contentFit="cover" />
          ) : (
            <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: colors.heroStart, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={tripTypeIcon(trip.trip_type)} size={22} color="#ffffff" />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '800' }} numberOfLines={1} accessibilityRole="header">{trip.title}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }} numberOfLines={1}>
              {[statusLabel, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 8 }}>
          {menuTiles.map(t => (
            <Pressable
              key={t.label}
              onPress={t.onPress}
              accessibilityRole="button"
              accessibilityLabel={t.label === 'Pin' ? 'Pin to the top' : t.label}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 72,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                backgroundColor: colors.primaryContainer,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Icon name={t.icon} size={22} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
        <SheetActions actions={menuRows} />
        <View style={{ height: 1, backgroundColor: colors.outlineVariant, marginVertical: 6 }} />
        <SheetActions actions={[menuEnd]} />
      </Sheet>
      <Sheet visible={shareOpen} onDismiss={() => setShareOpen(false)} title="Share this journey">
        <SheetActions actions={shareActions} />
      </Sheet>
      {PARTNERS_ENABLED && !everyday ? (
        <TripPartnersSheet
          trip={trip}
          myId={user?.id ?? null}
          visible={partnersOpen}
          onDismiss={() => setPartnersOpen(false)}
          onChanged={people => {
            setCrew(people);
            void load();
          }}
          onLeft={() => leaveScreen(goBackOrHome)}
        />
      ) : null}
      {cardMaker}
    </Screen>
    <TripTopBar title={trip.title} showName={nameUp} />
    </View>
  );
}
