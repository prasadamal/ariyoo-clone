import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { isLockHeld, lockIsOn, mayTurnLockOff, shouldLockOnReturn } from '../lib/lockHold';
import { msSince } from '../lib/phoneClock';
import { ActivityIndicator, Button, Portal, Text } from 'react-native-paper';
import { getBiometricLockEnabled, setBiometricLockEnabled } from '../lib/settings';
import { useAppTheme } from '../theme';
import { Icon } from '../ui/Icon';
import { WayfarePrivacy } from '../../modules/wayfare-privacy';

type Ctx = { enabled: boolean; setEnabled: (v: boolean) => Promise<boolean>; /** The journal is covered: nothing said now would be seen. */ locked: boolean; /** Locked, or covered while the app is left: windows that lie above the cover close for now (AppModal). */ covered: boolean };

const AppLockContext = createContext<Ctx | null>(null);

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const [enabled, setEnabledState] = useState(false);
  const [unlocked, setUnlocked] = useState(true);
  const [checking, setChecking] = useState(true);

  // The phone has no screen lock, fingerprint or face at all: the lock can't be satisfied, so the
  // journal stays locked and says how to fix it (never opens without a check).
  const [noSecurity, setNoSecurity] = useState(false);

  /** Any way the phone itself can confirm it's you: fingerprint, face, or the phone's PIN/pattern. Null: it didn't answer. */
  const phoneCanVerify = async () => {
    try {
      return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
    } catch {
      return null;
    }
  };
  const itsYou = async (options: LocalAuthentication.LocalAuthenticationOptions) =>
    (await LocalAuthentication.authenticateAsync({ ...options, disableDeviceFallback: false }).catch(() => null))?.success ?? false;

  /** Turning the lock on or off requires a successful check first (someone handed the unlocked phone can't switch it off). */
  const setEnabled = useCallback(async (v: boolean) => {
    if (!v) {
      if (!(await mayTurnLockOff(await phoneCanVerify(), () => itsYou({ promptMessage: 'Turn off Wayfare lock' })))) return false;
      await setBiometricLockEnabled(false);
      setEnabledState(false);
      setUnlocked(true);
      return true;
    }
    if (!(await phoneCanVerify())) return false;
    if (!(await itsYou({ promptMessage: 'Enable Wayfare lock' }))) return false;
    await setBiometricLockEnabled(true);
    setEnabledState(true);
    setUnlocked(true);
    return true;
  }, []);

  const promptUnlock = useCallback(async () => {
    if ((await phoneCanVerify()) === false) {
      setNoSecurity(true);
      setUnlocked(false);
      return;
    }
    setNoSecurity(false);
    setUnlocked(await itsYou({ promptMessage: 'Unlock Wayfare', cancelLabel: 'Cancel' }));
  }, []);

  useEffect(() => {
    lockIsOn(getBiometricLockEnabled)
      .then(v => {
        setEnabledState(v);
        setUnlocked(!v);
        if (v) promptUnlock();
      })
      .finally(() => setChecking(false));
  }, [promptUnlock]);

  // Leaving the app covers it (so the app switcher shows nothing private). Coming back asks to
  // unlock only after a real absence: not when Wayfare itself opened the camera or a photo picker,
  // and not after a few seconds in a share sheet or the UPI app.
  const [covered, setCovered] = useState(false);
  const leftAt = useRef<{ at: number; held: boolean } | null>(null);

  // Android 13+ also keeps the app switcher's picture blank while the lock is on: the system takes
  // it as the app leaves, sometimes before the cover above is drawn. Re-applied on every return,
  // since Android can rebuild the screen while the app is away.
  useEffect(() => {
    const apply = () => void WayfarePrivacy?.setRecentsPreviewHidden(enabled).catch(() => undefined);
    apply();
    if (!enabled) return;
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') apply();
    });
    return () => sub.remove();
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', s => {
      if (s === 'background') {
        if (!leftAt.current) leftAt.current = { at: Date.now(), held: isLockHeld() };
        if (!isLockHeld()) setCovered(true);
      }
      if (s === 'active') {
        const left = leftAt.current;
        leftAt.current = null;
        setCovered(false);
        if (left && shouldLockOnReturn(msSince(left.at), left.held || isLockHeld())) {
          setUnlocked(false);
          promptUnlock();
        }
      }
    });
    return () => sub.remove();
  }, [enabled, promptUnlock]);

  // The screens stay mounted underneath: the lock is an opaque cover on top. (Swapping the whole
  // app for the lock page threw away the open screen, so a photo coming back from the camera
  // landed on a screen that no longer existed and the app closed.)
  let cover: React.ReactNode = null;
  if (checking) {
    cover = (
      <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }]}>
        <ActivityIndicator />
      </View>
    );
  } else if (enabled && !unlocked) {
    cover = (
      <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: colors.background }]}>
        <Icon name="lock-outline" size={48} color={colors.primary} />
        <Text variant="headlineSmall" style={{ marginTop: 12, marginBottom: 8, fontWeight: '700' }}>
          Wayfare is locked
        </Text>
        <Text style={{ textAlign: 'center', color: colors.muted, marginBottom: 24 }}>
          {noSecurity
            ? 'This phone has no screen lock, fingerprint or face set up any more, so Wayfare can\u2019t check it\u2019s you. Set one up in your phone\u2019s settings, then come back.'
            : 'Use your fingerprint, face or phone PIN to open your travel journal.'}
        </Text>
        {noSecurity ? (
          <Button mode="outlined" icon="cog-outline" onPress={() => void Linking.openSettings()} style={{ marginBottom: 10 }}>
            Open phone settings
          </Button>
        ) : null}
        <Button mode="contained" icon="fingerprint" onPress={promptUnlock}>
          {noSecurity ? 'Try again' : 'Unlock'}
        </Button>
      </View>
    );
  } else if (enabled && covered) {
    cover = <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />;
  }

  return (
    <AppLockContext.Provider value={{ enabled, setEnabled, locked: checking || (enabled && !unlocked), covered: !!cover }}>
      <View style={{ flex: 1 }}>
        {/* While locked, the app underneath can't be reached by touch or by screen readers. */}
        <View style={{ flex: 1 }} pointerEvents={cover ? 'none' : 'auto'} importantForAccessibility={cover ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!cover}>
          {children}
        </View>
        {/* In a portal, so it also covers dialogs and menus that were open. */}
        {cover ? <Portal>{cover}</Portal> : null}
      </View>
    </AppLockContext.Provider>
  );
}

export function useAppLock() {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock outside provider');
  return ctx;
}
