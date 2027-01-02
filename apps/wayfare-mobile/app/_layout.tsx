// First what takes new positions in: some may have waited for this start. Without a screen, index.js sees to it.
import '../src/lib/locationTask';
import { flushTelemetry, installGlobalErrorReporting, reportError, track } from '../src/lib/telemetry';

// Errors nobody caught are reported (scrubbed, opt-out in Settings) before the app handles them.
installGlobalErrorReporting();
import { Stack, DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppState, Platform, View } from 'react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Button, Dialog, Provider as PaperProvider, Portal, Text } from 'react-native-paper';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import * as FileSystem from 'expo-file-system/legacy';
import { useQuickActionRouting } from 'expo-quick-actions/router';
import { AppLockProvider, useAppLock } from '../src/context/AppLockContext';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { InboxProvider } from '../src/context/InboxContext';
import { SyncProvider } from '../src/context/SyncContext';
import { ThemeProvider, useWayfareTheme } from '../src/context/ThemeContext';
import { ToastProvider, useToast } from '../src/context/ToastContext';
import { resumeLocationUpdates } from '../src/lib/locationTask';
import { endLaunchScreen } from '../src/lib/page';
import { refreshPushRegistration, useNotificationRouting } from '../src/lib/notifications';
import { isHiddenSocialRoute } from '../src/lib/features';
import { putOutShortcuts } from '../src/lib/appShortcuts';
import { canEditTrip } from '../src/lib/crew';
import { countNotBackedUp, getTrip, tidyMediaFilesSoon } from '../src/lib/localDb';
import { cameBackFromPicking } from '../src/lib/momentDraft';
import { listMomentDrafts, listMomentSorts } from '../src/lib/momentDraftStore';
import { shrinkClipsSoon } from '../src/lib/clipShrink';
import { clearShareLeftovers } from '../src/lib/mediaWipe';
import { noteSharedOriginals } from '../src/lib/sharedFiles';
import { startFreshWarning } from '../src/lib/startFreshWarning';
import { ask } from '../src/features/sync/useCloudBackup';
import { needsAccount } from '../src/lib/accountRoutes';
import { ON_WEB } from '../src/lib/onTheWeb';
import { HomeArrow } from '../src/ui/HomeArrow';
import { steadyTitleBar } from '../src/ui/steadyTitleBar';
import { DEVICE } from '../src/lib/device';

// Before anything is on screen: the first share can be the one that opened the app.
noteSharedOriginals();

// Social screens are switched off (src/lib/features.ts): an old link, notification or deep link to one
// lands on Journeys instead of a screen that shouldn't be reachable.
function SocialRouteGuard() {
  const segments = useSegments();
  const hidden = isHiddenSocialRoute(segments);
  useEffect(() => {
    if (hidden) router.replace('/(tabs)');
  }, [hidden]);
  return null;
}

/**
 * Moves between sign-in and Journeys when the account changes, only after the screens for the
 * new account are mounted. (Navigating from inside signIn/signOut raced the stack being rebuilt
 * for the new account, which closed the app on Android.)
 */
function AuthRouteGuard() {
  const { user, loading, journalReady, guest, offlineMode } = useAuth();
  const segments = useSegments();
  const first = (segments[0] as string | undefined) ?? '';
  useEffect(() => {
    if (loading || !journalReady) return;
    const t = setTimeout(() => {
      if (user && (first === 'login' || first === 'register' || first === 'auth-callback')) router.replace('/(tabs)');
      else if (!user && !guest && !offlineMode && needsAccount(first)) router.replace('/login');
    }, 0); // after this render's screen changes have committed
    return () => clearTimeout(t);
  }, [user?.id, loading, journalReady, guest, offlineMode, first]);
  return null;
}

/** Something shared into Wayfare from another app opens the "Save to Wayfare" screen. */
function ShareIntentRouter() {
  const { user, loading, journalReady, guest, offlineMode } = useAuth();
  const { hasShareIntent } = useShareIntentContext();
  const segments = useSegments();
  const first = (segments[0] as string | undefined) ?? '';
  useEffect(() => {
    if (!hasShareIntent || loading || !journalReady || first === 'shared') return;
    if (!user && !guest && !offlineMode) return; // after sign-in it opens
    const t = setTimeout(() => router.push('/shared' as never), 0);
    return () => clearTimeout(t);
  }, [hasShareIntent, user?.id, loading, journalReady, guest, offlineMode, first]);
  return null;
}

/** Once per launch, once the journal is open: photo and voice files nothing uses any more go. */
function MediaTidy() {
  const { loading, journalReady, ownerConflict } = useAuth();
  const started = useRef(false);
  useEffect(() => {
    if (started.current || loading || !journalReady || ownerConflict) return;
    started.current = true;
    tidyMediaFilesSoon();
    // Clips saved before this, or left half done when the app was closed.
    shrinkClipsSoon(30_000);
    void clearShareLeftovers(FileSystem, FileSystem.cacheDirectory);
  }, [loading, journalReady, ownerConflict]);
  return null;
}

/**
 * Android closed Wayfare while a moment was being written: once per launch, on Journeys, a way back
 * to it. Straight there when Wayfare's own camera or photo picker was open (the person is on their
 * way back to that moment). A link, a share or a shortcut that opened something else goes first.
 */
function UnsavedMoment() {
  const { user, guest, offlineMode, loading, journalReady, ownerConflict } = useAuth();
  const { hasShareIntent } = useShareIntentContext();
  const { locked } = useAppLock();
  const toast = useToast();
  const segments = useSegments() as string[];
  const onJourneys = segments[0] === '(tabs)' && segments.length === 1;
  const looked = useRef(false);
  const signedIn = Boolean(user || guest || offlineMode);
  useEffect(() => {
    if (looked.current || !onJourneys || !signedIn || loading || !journalReady || ownerConflict || locked || hasShareIntent) return;
    const t = setTimeout(async () => {
      looked.current = true;
      const [drafts, sorts] = await Promise.all([listMomentDrafts().catch(() => []), listMomentSorts().catch(() => [])]);
      // Photos being sorted were chosen in a moment box: with both left behind, they are what was open last.
      const waiting = [...sorts.map(s => ({ tripId: s.tripId, draft: s.sort, what: 'photos waiting to become moments' })), ...drafts.map(d => ({ ...d, what: 'an unsaved moment' }))].sort((a, b) => b.draft.savedAt - a.draft.savedAt);
      for (const { tripId, draft, what } of waiting) {
        const trip = await getTrip(tripId).catch(() => null);
        if (!trip || !canEditTrip(trip)) continue;
        const open = () => router.push({ pathname: '/trip/[id]', params: { id: tripId } });
        if (cameBackFromPicking(draft)) open();
        else toast(`You have ${what} in ${trip.title}.`, { label: 'Open', onPress: open });
        return;
      }
    }, 500);
    return () => clearTimeout(t);
  }, [onJourneys, signedIn, loading, journalReady, ownerConflict, locked, hasShareIntent, toast]);
  return null;
}

/** Long-press the app icon: New moment, Start a journey, Voice note, Notes. */
function AppShortcuts() {
  useQuickActionRouting();
  useEffect(() => {
    void putOutShortcuts().catch(() => undefined);
  }, []);
  return null;
}

function OwnerConflictDialog() {
  const { ownerConflict, resolveOwnerConflict } = useAuth();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolve = async (choice: 'wipe' | 'signout') => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      // Cloud backup is a choice now: the other account's journals may exist only on this phone.
      if (choice === 'wipe') {
        const warning = startFreshWarning(await countNotBackedUp().catch(() => ({ trips: 0, moments: 0, changes: 1 })));
        if (warning && !(await ask('Delete journals that were never backed up?', warning, 'Delete them', 'Cancel'))) return;
      }
      await resolveOwnerConflict(choice);
    }
    catch { setError('Could not complete this action. Your journals have not been assigned to this account. Retry.'); }
    finally { lock.current = false; setBusy(false); }
  };
  return (
    <Portal>
      <Dialog visible={ownerConflict} dismissable={false}>
        <Dialog.Title>Journals from another account</Dialog.Title>
        <Dialog.Content>
          <Text style={{ lineHeight: 21 }}>
            This device holds trips that belong to a different Wayfare account, so they will not be synced to this one.
            You can start fresh here after protecting any unsynced work, or sign out. Signing out stops this device’s recording; sign back into the original account to end any live link it owns.
          </Text>
          {error ? <Text accessibilityRole="alert">{error}</Text> : null}
        </Dialog.Content>
        <Dialog.Actions>
          <Button disabled={busy} onPress={() => { void resolve('signout'); }}>Sign out</Button>
          <Button mode="contained" disabled={busy} loading={busy} onPress={() => { void resolve('wipe'); }}>
            Start fresh here
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

/** Counts that the app was opened today (once a day) and sends waiting reports when it comes back. */
function UsageTracker() {
  useEffect(() => {
    void track('app_open');
    // Reports saved before the app last closed (a crash, or no signal) go out now.
    void flushTelemetry();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void track('app_open');
        void flushTelemetry();
      }
    });
    return () => sub.remove();
  }, []);
  return null;
}

/** Route recording / live location that was on when the app was closed starts again on open. */
function LocationResume() {
  const { journalReady, ownerConflict } = useAuth();
  const toast = useToast();
  const done = useRef(false);
  useEffect(() => {
    if (!journalReady || ownerConflict || done.current) return;
    done.current = true;
    void resumeLocationUpdates()
      .then(result => {
        if (result === 'route-stopped') toast('Route recording stopped: Wayfare couldn’t use your exact location. Start it again from the journey.');
        if (result === 'live-paused') toast('Your live link isn’t updated any more: Wayfare couldn’t use your location. Stop sharing in Safety, then start again.');
      })
      .catch(error => { void reportError(error, 'location-resume'); });
  }, [journalReady, ownerConflict, toast]);
  return null;
}

/** A tapped reminder opens its page, once the start page has sent the person on. */
function NotificationRouter() {
  useNotificationRouting((useSegments() as string[]).length > 0);
  return null;
}

function PushRegistrar() {
  const { user } = useAuth();
  useEffect(() => {
    if (user?.id) refreshPushRegistration();
  }, [user?.id]);
  return null;
}

/** Pages before sign-in. */
const NO_WAY_HOME = new Set(['login', 'register', 'forgot-password', 'reset-password']);

function RootStack() {
  const { user, loading, journalReady, ownerConflict, journalError, retryJournal, signOut } = useAuth();
  const [exitError, setExitError] = useState<string | null>(null);
  const { paperTheme } = useWayfareTheme();
  const c = paperTheme.colors;
  const blocked = loading || !journalReady;
  // In a browser the launch screen covers the page until there is something to see.
  const something = !blocked || Boolean(journalError) || ownerConflict;
  useEffect(() => {
    if (something) endLaunchScreen();
  }, [something]);
  return (
    <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }} pointerEvents={blocked ? 'none' : 'auto'} accessibilityElementsHidden={blocked} importantForAccessibility={blocked ? 'no-hide-descendants' : 'auto'}>
    <SocialRouteGuard />
    <AuthRouteGuard />
    <ShareIntentRouter />
    <NotificationRouter />
    <MediaTidy />
    <UnsavedMoment />
    <AppShortcuts />
    {/* Rebuilt once per account (not again when the journal check finishes): two rebuilds in a row
        during sign-in crashed the native screens on Android. The cover below hides the screens
        until this phone's journal is confirmed for the account. */}
    <Stack key={user?.id ?? 'guest'}
      screenOptions={({ navigation, route }) => ({
        ...steadyTitleBar,
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.onSurface,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: c.background },
        headerBackTitle: 'Back',
        ...(ON_WEB && user && !navigation.canGoBack() && !NO_WAY_HOME.has(route.name) ? { headerLeft: () => <HomeArrow /> } : null),
      })}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ title: '', headerShadowVisible: false }} />
      <Stack.Screen name="register" options={{ title: '', headerShadowVisible: false }} />
      <Stack.Screen name="forgot-password" options={{ title: 'Reset password' }} />
      <Stack.Screen name="reset-password" options={{ title: 'New password' }} />
      <Stack.Screen name="feedback" options={{ title: 'Send feedback' }} />
      <Stack.Screen name="find" options={{ title: 'Search' }} />
      <Stack.Screen name="invite/[token]" options={{ title: 'Journey invite' }} />
      <Stack.Screen name="trip/recap/[id]" options={{ title: 'Journey recap', presentation: 'modal' }} />
      <Stack.Screen name="trip/cover/[id]" options={{ title: 'Cover picture' }} />
      <Stack.Screen name="trip/wrapped/[id]" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
      <Stack.Screen name="guidelines" options={{ title: 'Community guidelines', presentation: 'modal' }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="trip/new" options={{ headerShown: false, presentation: 'modal' }} />
      {/* Its arrow stands close above the cover photo, in a bar of the page's own (TripTopBar). Set here once, never
          switched on the page: a title bar that changes while its page goes ends the app on Android (steadyTitleBar). */}
      <Stack.Screen name="trip/[id]" options={{ title: 'Journey', headerShown: false }} />
      <Stack.Screen name="trip/sort/[id]" options={{ headerShown: false, animation: 'slide_from_bottom' }} />
      <Stack.Screen name="trip/edit/[id]" options={{ title: 'Edit journey', presentation: 'modal' }} />
      <Stack.Screen name="entry/[id]" options={{ title: 'Edit moment', presentation: 'modal' }} />
      <Stack.Screen name="share/[shareId]" options={{ title: 'Shared journey' }} />
      <Stack.Screen name="post/new" options={{ title: 'New post', presentation: 'modal' }} />
      <Stack.Screen name="post/[id]" options={{ title: 'Post' }} />
      <Stack.Screen name="user/[id]" options={{ title: '' }} />
      <Stack.Screen name="profile/edit" options={{ title: 'Edit profile', presentation: 'modal' }} />
      <Stack.Screen name="follows/[id]" options={{ title: 'Travellers' }} />
      <Stack.Screen name="search" options={{ title: 'Find travellers' }} />
      <Stack.Screen name="chat/[id]" options={{ title: '' }} />
      <Stack.Screen name="join/[code]" options={{ title: 'Join crew' }} />
      <Stack.Screen name="board/new" options={{ title: 'Post to the board', presentation: 'modal' }} />
      <Stack.Screen name="board/[id]" options={{ title: 'Board' }} />
      <Stack.Screen name="place/[key]" options={{ title: '' }} />
      <Stack.Screen name="safety" options={{ title: 'Safety' }} />
      <Stack.Screen name="live/[id]" options={{ title: 'Live location' }} />
      <Stack.Screen name="wrapped" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
      <Stack.Screen name="badges" options={{ title: 'Badges & tiers' }} />
      <Stack.Screen name="tools/currency" options={{ title: 'Currency converter' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="trips/[status]" options={{ title: 'Journeys' }} />
      <Stack.Screen name="passport" options={{ title: 'Passport' }} />
      <Stack.Screen name="blocked" options={{ title: 'Blocked travellers' }} />
      <Stack.Screen name="shared" options={{ title: 'Save to Wayfare', presentation: 'modal' }} />
      <Stack.Screen name="quick/[action]" options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
    </Stack>
    </View>
    {blocked ? <View accessibilityViewIsModal style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: c.background }}>
      {journalError ? <>
        <Text accessibilityRole="alert">{journalError}</Text>
        <Button onPress={retryJournal}>Retry</Button>
        <Button onPress={() => { void signOut().catch(() => setExitError('Could not sign out. Retry when connected.')); }}>Sign out</Button>
        {exitError ? <Text accessibilityRole="alert">{exitError}</Text> : null}
      </> : ownerConflict ? <Text>Choose how to handle this device’s journal.</Text> : <ActivityIndicator />}
    </View> : null}
    </View>
  );
}

function ThemedRoot() {
  const { paperTheme, isDark } = useWayfareTheme();
  const c = paperTheme.colors;
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: c.primary,
        background: c.background,
        card: c.background,
        text: c.onSurface,
        border: c.border,
        notification: c.primary,
      },
    };
  }, [isDark, c]);
  return (
    <PaperProvider theme={paperTheme}>
      <NavigationThemeProvider value={navTheme}>
        <ToastProvider>
          <AuthProvider>
            <SyncProvider>
              <InboxProvider>
                <AppLockProvider>
                  {/* Swipe-up sheets render here, inside the theme and toast providers they use. */}
                  <BottomSheetModalProvider>
                    <StatusBar style={isDark ? 'light' : 'dark'} />
                    <PushRegistrar />
                    <LocationResume />
                    <UsageTracker />
                    <RootStack />
                    <OwnerConflictDialog />
                  </BottomSheetModalProvider>
                </AppLockProvider>
              </InboxProvider>
            </SyncProvider>
          </AuthProvider>
        </ToastProvider>
      </NavigationThemeProvider>
    </PaperProvider>
  );
}

/**
 * If any screen throws while rendering, show a calm retry page instead of closing the app.
 * (expo-router calls this for errors under the root layout.)
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    endLaunchScreen();
    void reportError(error, 'screen');
  }, [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#ffffff' }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: '#1c1917', textAlign: 'center' }}>Something went wrong</Text>
      <Text style={{ color: '#6b6b72', textAlign: 'center', marginTop: 6, lineHeight: 20 }}>
        Your journals are safe on this {DEVICE}. Try again, and if it keeps happening, restart the app.
      </Text>
      <Text style={{ color: '#a1a1aa', fontSize: 11, marginTop: 10, textAlign: 'center' }} numberOfLines={3}>
        {error?.message}
      </Text>
      <Button mode="contained" onPress={() => { void retry(); }} style={{ marginTop: 16 }} buttonColor="#6a01a3">
        Try again
      </Button>
    </View>
  );
}

export default function RootLayout() {
  return (
    // Gestures (swipe-up sheets) and the keyboard tracker wrap the whole app.
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Things shared into Wayfare from other apps (Android share sheet). Off on the web. */}
      <ShareIntentProvider options={{ resetOnBackground: true }}>
        <KeyboardProvider>
          <ThemeProvider>
            <ThemedRoot />
          </ThemeProvider>
        </KeyboardProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  );
}
