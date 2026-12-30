import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAppLock } from '../../src/context/AppLockContext';
import { useAuth, useCanStartJourney } from '../../src/context/AuthContext';
import { takeLaunch } from '../../src/lib/appShortcuts';
import { journeysOnly } from '../../src/lib/everyday';
import { isPartnerTrip } from '../../src/lib/crewRules';
import { listTrips } from '../../src/lib/localDb';
import { loadPins } from '../../src/lib/pins';
import { quickTarget, type Launch } from '../../src/lib/quickActions';
import { leaveRecordPass } from '../../src/lib/recordPass';
import { useToast } from '../../src/context/ToastContext';
import { useAppTheme } from '../../src/theme';

/** The tap being followed. Kept here, because the screens are rebuilt when the saved sign-in loads at start-up. */
let following: { mark?: string; launch: Promise<Launch> } | null = null;

/**
 * Where app-icon shortcuts and home-screen widget buttons arrive (wayfare://quick/moment and so on):
 * works out the right journey and moves on to it. `k` is the button's mark (src/lib/launchMark.ts): an old
 * tap that Android hands over again just opens Journeys, and a double tap counts as one.
 */
export default function QuickAction() {
  const { colors } = useAppTheme();
  const { action, trip, k } = useLocalSearchParams<{ action: string; trip?: string; k?: string }>();
  const { user, guest, offlineMode, loading, journalReady } = useAuth();
  const { locked } = useAppLock();
  const canStartJourney = useCanStartJourney();
  const toast = useToast();
  const navigation = useNavigation();

  useEffect(() => {
    // Behind the app lock nothing starts, the microphone least of all.
    if (loading || !journalReady || locked) return;
    let live = true;
    (async () => {
      if (!following || following.mark !== k) following = { mark: k, launch: takeLaunch(k) };
      const launch = await following.launch;
      const known = Boolean(user || guest || offlineMode);
      const [trips, pins] = known ? await Promise.all([listTrips().then(journeysOnly), loadPins(user?.id ?? 'guest')]) : [[], []];
      if (!live) return;
      following = null;
      if (!known) {
        router.replace('/');
        return;
      }
      if (launch === 'again') {
        // The first tap has opened the page already: this one only steps aside.
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)');
        return;
      }
      if (launch === 'old') {
        router.dismissTo('/(tabs)');
        return;
      }
      // Trip notes are the owner's: in a trip you're a Trip Partner in there are none to open.
      const target = quickTarget(String(action), action === 'notes' ? trips.filter(t => !isPartnerTrip(t)) : trips, { pins, canStartJourney, tripId: trip ?? null, startMic: launch === 'new' });
      if (action === 'record' && !target.startsWith('/trip/')) toast('No journey is on the road. Open a journey to record a voice note.');
      else if (action === 'record' && launch !== 'new') toast('Tap the microphone to record.');
      leaveRecordPass(target);
      // The main pages are usually open right under this one: back to them, or every tap would put another set on top.
      const under = navigation.getState()?.routes.at(-2)?.name;
      if (under === '(tabs)' && target.startsWith('/(tabs)')) router.dismissTo(target as never);
      else router.replace(target as never);
    })().catch(() => router.replace('/(tabs)'));
    return () => {
      live = false;
    };
  }, [action, trip, k, user?.id, guest, offlineMode, loading, journalReady, canStartJourney, locked, navigation]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}
