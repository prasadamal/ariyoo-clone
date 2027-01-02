import * as Location from 'expo-location';
import * as LocalAuthentication from 'expo-local-authentication';
import { router } from 'expo-router';
import { getDiaryReminder, hourLabel, REMINDER_HOURS, setDiaryReminder, type DiaryReminder } from '../src/lib/diaryReminder';
import { crashReportsEnabled, setCrashReportsEnabled, setTelemetryEnabled, telemetryEnabled } from '../src/lib/telemetry';
import { ChipSelect } from '../src/ui/ChipSelect';
import { Children, useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { ActivityIndicator, Button, Dialog, Portal, SegmentedButtons, Switch, Text } from 'react-native-paper';
import { DialogTextInput } from '../src/ui/TextInput';
import { PLAY_STORE_URL, PRIVACY_URL, RUNNING_VERSION, SUPPORT_EMAIL, TERMS_URL } from '../src/config';
import { useAppLock } from '../src/context/AppLockContext';
import { useAuth, useCanConnect } from '../src/context/AuthContext';
import { useSync } from '../src/context/SyncContext';
import { ask, useCloudBackup } from '../src/features/sync/useCloudBackup';
import { useWayfareTheme, type ThemeMode } from '../src/context/ThemeContext';
import { useToast } from '../src/context/ToastContext';
import { timeAgoPhrase } from '../src/lib/format';
import { stopDeviceActivity } from '../src/lib/deviceActivity';
import { wipeDevice } from '../src/lib/wipeDevice';
import { backupLine, backupState, phoneOnlyWarning, signOutMessage } from '../src/lib/backupStatus';
import { deleteAccountAlert } from '../src/lib/accountDeletion';
import { listPhoneOnlyMediaUris } from '../src/lib/localDb';
import { disablePush, enablePush, forgetPushToken, getPushPreference, pushPossible, type PushPreference } from '../src/lib/notifications';
import { setLocalOwner, withBackupStopped } from '../src/lib/sync';
import { clearDeletedAccountSession, deleteMyAccount, updateMyProfile } from '../src/social/profiles';
import { revokeAppleBeforeDelete } from '../src/lib/appleSignIn';
import { useAppTheme } from '../src/theme';
import { Icon } from '../src/ui/Icon';
import { Notice } from '../src/ui/Notice';
import { Screen } from '../src/ui/Screen';
import { SectionHeader } from '../src/ui/SectionHeader';
import { CREW_ENABLED, SOCIAL_ENABLED } from '../src/lib/features';
import { packingNudgesActive, setPackingNudgesEnabled } from '../src/lib/packingReminders';
import { journeysOnly } from '../src/lib/everydayMemories';
import { listTrips } from '../src/lib/localDb';
import { DataCredit } from '../src/ui/DataCredit';
import { FromAriyoo } from '../src/ui/FromAriyoo';
import { DEVICE, KEEP_PLACE } from '../src/lib/device';
import { ON_WEB } from '../src/lib/onTheWeb';
import { addDiaryReminderToCalendar, addPackingRemindersToCalendar } from '../src/lib/webReminders';
import { InstallCard } from '../src/components/InstallCard';
import { userMessage } from '../src/lib/userMessage';
import { openLink } from '../src/lib/openLink';
import { canKeepFiles, keepFiles } from '../src/lib/keepFiles';
import { canCopyToGallery, saveCameraPhotosEnabled, setSaveCameraPhotosEnabled } from '../src/lib/saveToGallery';
import { getAutoPinEnabled, setAutoPinEnabled } from '../src/lib/autoPin';

/** A rounded card holding a group of rows, with a thin line between rows. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const rows = Children.toArray(children).filter(Boolean);
  if (!rows.length) return null;
  return (
    <View style={{ marginTop: 20 }}>
      <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13, marginLeft: 8, marginBottom: 8 }}>{title}</Text>
      <View style={{ backgroundColor: colors.surfaceVariant, borderRadius: 22, overflow: 'hidden' }}>
        {rows.map((row, i) => (
          <View key={i} style={i ? { borderTopWidth: 1, borderTopColor: colors.background } : undefined}>
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

function RowIcon({ icon, danger }: { icon: string; danger?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? colors.errorContainer : colors.primaryContainer }}>
      <Icon name={icon} size={20} color={danger ? colors.error : colors.primary} />
    </View>
  );
}

function RowText({ title, body, danger }: { title: string; body?: string; danger?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ fontWeight: '600', fontSize: 15, color: danger ? colors.error : colors.onSurface }}>{title}</Text>
      {body ? <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 1 }}>{body}</Text> : null}
    </View>
  );
}

function ToggleRow({ icon, title, body, value, onChange, disabled }: { icon: string; title: string; body: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value} // a browser reads only this one
      accessibilityLabel={title}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, minHeight: 64, opacity: disabled ? 0.5 : 1 }}
    >
      <RowIcon icon={icon} />
      <RowText title={title} body={body} />
      {/* Only for the eye: the row is the switch. In a browser it was read out a second time, without a name. */}
      <View aria-hidden style={ON_WEB ? { pointerEvents: 'none' } : undefined}>
        <Switch value={value} onValueChange={onChange} disabled={disabled} accessibilityElementsHidden importantForAccessibility="no" />
      </View>
    </Pressable>
  );
}

function LinkRow({ icon, title, body, onPress, danger }: { icon: string; title: string; body?: string; onPress: () => void; danger?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} android_ripple={{ color: colors.primaryContainer }} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, minHeight: 60 }}>
      <RowIcon icon={icon} danger={danger} />
      <RowText title={title} body={body} danger={danger} />
      <Icon name="chevron-right" size={20} color={colors.muted} />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const toast = useToast();
  const [reminder, setReminder] = useState<DiaryReminder>({ on: false, hour: 21 });
  // On only when reminders will really arrive (switched on and notifications allowed); turning it
  // on asks for the permission.
  const [packNudges, setPackNudges] = useState(false);
  const [galleryCopy, setGalleryCopy] = useState(true);
  // A flip made before the saved choice has loaded wins over it.
  const galleryTouched = useRef(false);
  useEffect(() => { void saveCameraPhotosEnabled().then(v => { if (!galleryTouched.current) setGalleryCopy(v); }); }, []);
  const toggleGalleryCopy = (v: boolean) => {
    galleryTouched.current = true;
    setGalleryCopy(v);
    setSaveCameraPhotosEnabled(v).catch(() => { setGalleryCopy(!v); toast('Couldn\u2019t save that setting. Try again.'); });
  };
  useEffect(() => {
    packingNudgesActive().then(setPackNudges).catch(() => undefined);
  }, []);
  // Pin moments during journeys (on unless turned off). A flip made before it loads wins.
  const [autoPin, setAutoPin] = useState(true);
  const autoPinTouched = useRef(false);
  useEffect(() => { void getAutoPinEnabled().then(v => { if (!autoPinTouched.current) setAutoPin(v); }); }, []);
  const toggleAutoPin = (v: boolean) => {
    autoPinTouched.current = true;
    setAutoPin(v);
    // Switched on by hand: then the phone may ask for location right here.
    if (v) void Location.requestForegroundPermissionsAsync().catch(() => undefined);
    setAutoPinEnabled(v).catch(() => { setAutoPin(!v); toast('Couldn\u2019t save that setting. Try again.'); });
  };
  const [telemetryOn, setTelemetryOn] = useState(false);
  const [crashOn, setCrashOn] = useState(true);
  useEffect(() => {
    crashReportsEnabled().then(setCrashOn).catch(() => undefined);
    getDiaryReminder().then(setReminder).catch(() => undefined);
    telemetryEnabled().then(setTelemetryOn).catch(() => undefined);
  }, []);
  const changeReminder = async (next: DiaryReminder) => {
    const before = reminder;
    setReminder(next);
    try {
      await setDiaryReminder(next);
      if (next.on) toast(`Reminder set for ${hourLabel(next.hour)} every day`);
    } catch (e) {
      setReminder(before);
      toast(userMessage(e, 'Could not set the reminder'));
    }
  };
  const { user, profile, offlineMode, guest, signOut, refreshProfile } = useAuth();
  const canConnect = useCanConnect();
  const { mode, setMode } = useWayfareTheme();
  const { enabled: lockEnabled, setEnabled: setLock } = useAppLock();
  const { syncing, syncNow, pending, phoneOnly, lastSyncAt, lastErrors, noAnswer, setCloudOn, refreshPending } = useSync();
  const { cloudOn, ensureBackup } = useCloudBackup();
  const toggleBackup = async (on: boolean) => {
    if (on) return void (await ensureBackup());
    const linked = (await listTrips().catch(() => [])).some(t => t.visibility === 'link' && !t.owner_id);
    const off = await ask(
      'Turn off cloud backup?',
      `New journeys, moments and photos stay on this ${DEVICE} only. What is already backed up stays in your account until you delete the account.${linked ? ' Your trip links stay on and keep showing what is backed up now.' : ''}`,
      'Turn off',
      'Keep on'
    );
    if (!off) return;
    try {
      await setCloudOn(false);
    } catch (e) {
      toast(userMessage(e, 'Could not turn off backup'));
    }
  };
  const [push, setPush] = useState<PushPreference>('unset');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    getPushPreference().then(setPush).catch(() => undefined);
  }, []);

  const updatePrivacy = async (patch: Parameters<typeof updateMyProfile>[0]) => {
    try {
      await updateMyProfile(patch);
      await refreshProfile();
    } catch (e) {
      toast(userMessage(e, 'Could not save'));
    }
  };

  const togglePush = async (on: boolean) => {
    if (on) {
      const r = await enablePush().catch(e => ({ ok: false, message: userMessage(e, 'Could not enable') }));
      toast(r.message);
      setPush(r.ok ? 'on' : 'off');
    } else {
      try {
        await disablePush();
        setPush('off');
      } catch (e) {
        toast(userMessage(e, 'Could not turn off'));
      }
    }
  };

  // Reminders and check-in alerts are scheduled on the phone and need no push. Push carries the owner's rare messages
  // (admin page, "Send a notification") and, once they are on, crew and social updates. It needs an account.
  const canPush = pushPossible();
  const newsRow = canConnect && canPush !== 'no' ? (
    <ToggleRow
      icon="bell-outline"
      title={CREW_ENABLED || SOCIAL_ENABLED ? 'Push notifications' : 'News from Wayfare'}
      body={
        canPush === 'home-screen-first'
          ? 'On an iPhone this works once Wayfare is on your Home Screen. Open it from there and switch it on.'
          : canPush === 'blocked'
            ? 'Notifications from Wayfare are blocked. Allow them in the settings of this browser or phone.'
            : CREW_ENABLED || SOCIAL_ENABLED
              ? 'Crew and travel-friend updates, and rarely news from Wayfare.'
              : 'A rare notification when something important is new.'
      }
      value={push === 'on' && canPush === 'yes'}
      onChange={togglePush}
      disabled={canPush !== 'yes'}
    />
  ) : null;

  /** Browser only: a reminder for the calendar. */
  const remind = async (add: () => Promise<void>) => {
    try {
      await add();
    } catch (e) {
      toast(userMessage(e, 'Could not open your calendar'));
    }
  };

  const toggleLock = async (on: boolean) => {
    try {
      const ok = await setLock(on);
      if (ok || !on) return;
      // Not switched on: either the phone has no screen lock at all, or the person cancelled the check.
      const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
      if (level === LocalAuthentication.SecurityLevel.NONE) toast(`Set a screen lock (PIN, pattern, fingerprint or face) on this ${DEVICE} first.`);
    } catch (e) {
      toast(userMessage(e, 'Could not change the lock'));
    }
  };

  const backup = { syncing, errors: lastErrors, noAnswer, pending, lastSyncAt };
  const backupVerified = backupState(backup) === 'verified';
  // In plain words: the sync's own notes name tables and error codes.
  const backupProblems = [...new Set(lastErrors.map(e => userMessage(e, `Some changes aren’t backed up yet. They are safe on this ${DEVICE}, and Wayfare tries again by itself.`)))].slice(0, 2).join(' ');

  // Covers and video clips live on this phone only. Before journals are removed from it, the person
  // can copy them to the gallery (they're named in the sign-out box and the remove question).
  const phoneOnlyText = phoneOnlyWarning(phoneOnly);
  const [savingPhoneOnly, setSavingPhoneOnly] = useState(false);
  const savePhoneOnly = async () => {
    setSavingPhoneOnly(true);
    try {
      const uris = await listPhoneOnlyMediaUris();
      const saved = await keepFiles(uris);
      toast(saved === uris.length ? `Saved ${saved} to your ${KEEP_PLACE}` : `Saved ${saved} of ${uris.length} to your ${KEEP_PLACE}`);
      return saved === uris.length;
    } catch (e) {
      toast(userMessage(e, `Could not save them to your ${KEEP_PLACE}`));
      return false;
    } finally {
      setSavingPhoneOnly(false);
    }
  };

  const signOutKeep = async () => {
    setSignOutBusy('keep');
    try { await forgetPushToken(); await signOut(); setSignOutOpen(false); }
    catch (e) { toast(userMessage(e, 'Could not sign out. Retry.')); }
    finally { setSignOutBusy(null); }
  };

  // Removing journals is only offered once a backup is verified; otherwise "keep" is the safe choice
  // and "Sync first" lets the traveller verify before trying again.
  // The sign-out box follows the backup as it runs: "still running" turns into "backed up" (and the
  // option to remove journals from this phone appears) without closing and reopening it.
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState<'keep' | 'wipe' | null>(null);
  const confirmSignOut = () => {
    void refreshPending();
    setSignOutOpen(true);
  };
  const signOutAndWipe = async () => {
    setSignOutBusy('wipe');
    try { await forgetPushToken(); await signOut({ wipeLocal: true }); }
    catch (e) { toast(userMessage(e, 'Could not sign out and clear this device. Retry.')); }
    finally { setSignOutBusy(null); }
  };
  const signOutDialog = (
    <Portal>
      <Dialog visible={signOutOpen} onDismiss={() => !signOutBusy && setSignOutOpen(false)}>
        <Dialog.Title>Sign out?</Dialog.Title>
        <Dialog.Content>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {syncing ? <ActivityIndicator size={18} color={colors.primary} /> : <Icon name={backupVerified ? 'cloud-check-outline' : 'cloud-alert-outline'} size={20} color={backupVerified ? colors.success : colors.warning} />}
            <Text style={{ flex: 1, lineHeight: 20 }}>{cloudOn === false ? `Cloud backup is off, so your journals are only on this ${DEVICE}. Back up first, or keep them here.` : signOutMessage(backup)}</Text>
          </View>
          {backupVerified && phoneOnlyText ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 12 }}>
              <Icon name="cellphone-lock" size={20} color={colors.warning} />
              <Text style={{ flex: 1, lineHeight: 20 }}>{phoneOnlyText}</Text>
            </View>
          ) : null}
        </Dialog.Content>
        <View style={{ paddingHorizontal: 24, paddingBottom: 20, gap: 8 }}>
          {!backupVerified ? (
            <Button mode="contained" icon="cloud-sync-outline" loading={syncing} disabled={syncing || !!signOutBusy} onPress={() => void (cloudOn ? syncNow() : ensureBackup())}>
              {syncing ? 'Backing up…' : 'Back up now'}
            </Button>
          ) : null}
          <Button mode={backupVerified ? 'contained' : 'outlined'} loading={signOutBusy === 'keep'} disabled={!!signOutBusy} onPress={() => void signOutKeep()} labelStyle={{ marginHorizontal: 12 }}>
            Sign out, keep journals here
          </Button>
          {backupVerified && phoneOnlyText && canKeepFiles() ? (
            <Button mode="outlined" icon="image-move" loading={savingPhoneOnly} disabled={savingPhoneOnly || !!signOutBusy} onPress={() => void savePhoneOnly()}>
              Save them to my {KEEP_PLACE}
            </Button>
          ) : null}
          {backupVerified ? (
            <Button mode="outlined" textColor={colors.danger} loading={signOutBusy === 'wipe'} disabled={!!signOutBusy || savingPhoneOnly} onPress={signOutAndWipe} labelStyle={{ marginHorizontal: 12 }}>
              Sign out & remove from phone
            </Button>
          ) : null}
          <Button disabled={!!signOutBusy} onPress={() => setSignOutOpen(false)}>Cancel</Button>
        </View>
      </Dialog>
    </Portal>
  );

  const deleteAccount = async () => {
    setDeleting(true);
    // Until the account is gone and signed out here: no photo may go up after the files are deleted.
    await withBackupStopped(deleteAccountNow);
  };

  const deleteAccountNow = async () => {
    try {
      // iPhone, Sign in with Apple: Apple confirms once so Wayfare's Apple sign-in is revoked too.
      if ((await revokeAppleBeforeDelete(user?.app_metadata?.providers)) === 'cancelled') {
        setDeleting(false);
        Alert.alert('Account not deleted', 'Confirm with Apple to delete your account. Nothing was deleted.');
        return;
      }
      await forgetPushToken();
      await stopDeviceActivity();
      await deleteMyAccount();
    } catch (e) {
      setDeleting(false);
      Alert.alert(...deleteAccountAlert('cloud', userMessage(e, 'Could not delete the account. Check your connection and try again.')));
      return;
    }
    // The account is gone from here on: a problem now is only about files left on this phone, and
    // trying again repeats just the phone cleanup, never the account deletion.
    setDeleteOpen(false);
    const cleanUp = async (): Promise<void> => {
      try {
        await wipeDevice();
        await setLocalOwner(null);
        Alert.alert(...deleteAccountAlert('done'));
      } catch {
        Alert.alert(...deleteAccountAlert('phone'), [
          { text: 'Later', style: 'cancel' },
          { text: 'Try again', onPress: () => void cleanUp() },
        ]);
      }
    };
    try {
      await cleanUp();
    } finally {
      setDeleting(false);
      // Signing out rebuilds the screens; AuthRouteGuard then shows sign-in. It comes after the
      // phone cleanup so this screen isn't taken away halfway through it.
      await clearDeletedAccountSession();
    }
  };

  const removeFromPhone = async () => {
    if (syncing) toast('Finishing the backup first, then your journals are removed.');
    try {
      await stopDeviceActivity();
      await wipeDevice();
      toast(`Removed from this ${DEVICE}`);
    } catch (e) {
      toast(userMessage(e, 'Could not remove this device’s journals. Retry.'));
    } finally {
      void refreshPending();
    }
  };
  const clearDeviceData = () => {
    const base = backupVerified ? 'This deletes every trip, photo and voice note on this device, plus your emergency contacts and other details saved here. Your backup stays in your account.' : 'Your backup isn’t verified yet, so anything not synced will be lost for good. This deletes every trip, photo and voice note on this device, plus your emergency contacts and other details saved here.';
    const offerSave = Boolean(phoneOnlyText) && canKeepFiles();
    Alert.alert(`Remove journals from this ${DEVICE}?`, phoneOnlyText ? `${base}\n\n${phoneOnlyText}` : base, [
      { text: 'Cancel', style: 'cancel' },
      ...(offerSave
        ? [{ text: `Save to ${KEEP_PLACE}, then remove`, onPress: () => void (async () => { if (await savePhoneOnly()) await removeFromPhone(); })() }]
        : []),
      { text: 'Remove', style: 'destructive' as const, onPress: () => void removeFromPhone() },
    ]);
  };

  // Top card: who you are and whether the journals are backed up, with the one action that matters.
  const signedIn = Boolean(user) && !guest && !offlineMode;
  // Same words as the line on Home (see backupLine).
  const backupText = backupLine({
    ...backup,
    account: offlineMode ? 'offline' : signedIn ? 'signedIn' : 'guest',
    cloudOn,
    phoneOnly,
    ago: lastSyncAt ? timeAgoPhrase(lastSyncAt) : null,
  });
  const backupGood = signedIn && cloudOn === true && backupVerified;
  const themeOptions: { value: ThemeMode; label: string; icon: string }[] = [
    { value: 'light', label: 'Light', icon: 'white-balance-sunny' },
    { value: 'dark', label: 'Dark', icon: 'weather-night' },
    { value: 'system', label: DEVICE === 'phone' ? 'Phone' : 'Computer', icon: DEVICE === 'phone' ? 'cellphone' : 'laptop' },
  ];

  return (
    <Screen>
      <View style={{ borderRadius: 24, padding: 16, gap: 12, backgroundColor: colors.card }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#ffffff26', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={signedIn ? 'account' : 'account-outline'} size={26} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 17 }} numberOfLines={1}>
              {signedIn ? profile?.display_name || user?.email || 'Your account' : 'Using Wayfare without an account'}
            </Text>
            {signedIn && user?.email ? <Text style={{ color: '#ffffffcc', fontSize: 13 }} numberOfLines={1}>{user.email}</Text> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#ffffff1f', borderRadius: 16, paddingVertical: 8, paddingLeft: 12, paddingRight: 8 }}>
          {syncing ? <ActivityIndicator size={14} color="#fff" /> : <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: backupGood ? '#7ee2a8' : colors.secondary }} />}
          <Text style={{ color: '#fff', fontSize: 13, flex: 1 }}>{backupText}</Text>
          {offlineMode ? null : !signedIn ? (
            <Button compact mode="contained" buttonColor="#fff" textColor={colors.onWhite} onPress={() => router.push('/login')}>
              Sign in
            </Button>
          ) : cloudOn ? (
            <Button compact mode="contained" buttonColor="#fff" textColor={colors.onWhite} onPress={() => syncNow()} loading={syncing} disabled={syncing}>
              Sync now
            </Button>
          ) : null}
        </View>
      </View>
      {signedIn && backupState(backup) === 'error' ? <View style={{ marginTop: 10 }}><Notice tone="error" text={backupProblems} /></View> : null}

      <InstallCard place="settings" />

      {/* A website can't ring once it is closed: there the calendar does it. */}
      {ON_WEB ? (
        <Group title="Reminders">
          <LinkRow icon="notebook-edit-outline" title="Daily reminder" body="Put it in your calendar: it rings every evening, also with Wayfare closed." onPress={() => void remind(async () => { await addDiaryReminderToCalendar(); })} />
          <LinkRow
            icon="bag-checked"
            title="Packing reminders"
            body="Put them in your calendar: 3 days before each journey and the evening before."
            onPress={() => void remind(async () => {
              if ((await addPackingRemindersToCalendar(journeysOnly(await listTrips()))) === 'none') toast('No journey with a start date is coming up.');
            })}
          />
          {newsRow}
        </Group>
      ) : (
      <Group title="Journal">
        <ToggleRow
          icon="notebook-edit-outline"
          title="Daily reminder"
          body={reminder.on ? `Every day at ${hourLabel(reminder.hour)}, a nudge to write today's page.` : "A gentle nudge each evening to write today's page."}
          value={reminder.on}
          onChange={on => changeReminder({ ...reminder, on })}
        />
        {reminder.on ? (
          <View style={{ paddingHorizontal: 14, paddingVertical: 10 }}>
            <ChipSelect
              options={REMINDER_HOURS.map(h => ({ value: String(h), label: hourLabel(h) }))}
              value={String(reminder.hour)}
              onChange={h => changeReminder({ ...reminder, hour: Number(h) })}
            />
          </View>
        ) : null}
        <ToggleRow
          icon="bag-checked"
          title="Packing reminders"
          body="3 days before a journey and the evening before: what's left to pack."
          value={packNudges}
          onChange={async on => {
            try {
              await setPackingNudgesEnabled(on, journeysOnly(await listTrips()));
              setPackNudges(on);
            } catch (e) {
              toast(userMessage(e, 'Could not change packing reminders'));
            }
          }}
        />
        {newsRow}
        {/* Android 10 and older would need storage access for this, which Wayfare doesn't ask for. */}
        {canCopyToGallery() ? (
          <ToggleRow
            icon="image-move"
            title="Save photos to gallery"
            body="Photos and clips you take in Wayfare are copied to your gallery when you save the moment."
            value={galleryCopy}
            onChange={toggleGalleryCopy}
          />
        ) : null}
      </Group>
      )}

      <View style={{ marginTop: 20 }}>
        <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13, marginLeft: 8, marginBottom: 8 }}>Appearance</Text>
        <View style={{ flexDirection: 'row', gap: 6, padding: 6, borderRadius: 22, backgroundColor: colors.surfaceVariant }} accessibilityRole="radiogroup">
          {themeOptions.map(o => {
            const on = mode === o.value;
            return (
              <Pressable
                key={o.value}
                onPress={() => void setMode(o.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 16, backgroundColor: on ? colors.primaryContainer : 'transparent' }}
              >
                <Icon name={o.icon} size={20} color={on ? colors.primary : colors.onSurfaceVariant} />
                <Text style={{ fontSize: 13, fontWeight: on ? '700' : '400', color: on ? colors.primary : colors.onSurfaceVariant }}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Group title="Privacy and security">
        <ToggleRow icon="fingerprint" title="App lock" body={ON_WEB ? `Fingerprint, face or your ${DEVICE}’s passcode to open your journal here.` : 'Fingerprint, face or phone PIN to open your journal.'} value={lockEnabled} onChange={toggleLock} />
        <ToggleRow
          icon="map-marker-check-outline"
          title="Pin moments during journeys"
          body="While a journey of yours is on, a new moment takes the place you're at. × in the moment box takes it off. People with your trip link see places too."
          value={autoPin}
          onChange={toggleAutoPin}
        />
        <ToggleRow
          icon="chart-box-outline"
          title="Usage counts"
          body="Counts like “a moment was added” for this install, never your words, photos or places."
          value={telemetryOn}
          onChange={async on => {
            setTelemetryOn(on);
            try {
              await setTelemetryEnabled(on);
            } catch (e) {
              setTelemetryOn(!on);
              toast(userMessage(e, 'Could not save'));
            }
          }}
        />
        <ToggleRow
          icon="bug-outline"
          title="Crash reports"
          body="Error messages with personal details removed, so we can fix what breaks."
          value={crashOn}
          onChange={async on => {
            setCrashOn(on);
            try {
              await setCrashReportsEnabled(on);
            } catch (e) {
              setCrashOn(!on);
              toast(userMessage(e, 'Could not save'));
            }
          }}
        />
      </Group>

      {canConnect && profile && SOCIAL_ENABLED ? (
        <>
          <SectionHeader title="Privacy" />
          <ToggleRow
            icon="account-search-outline"
            title="Discoverable"
            body="Appear in search, suggestions, nearby and trip matches. Turning this off hides you from people who do not follow you."
            value={profile.is_discoverable}
            onChange={v => updatePrivacy({ is_discoverable: v })}
          />
          <Text style={{ fontWeight: '600', marginTop: 8, marginBottom: 6 }}>Who can message you</Text>
          <SegmentedButtons
            value={profile.allow_messages}
            onValueChange={v => updatePrivacy({ allow_messages: v as 'everyone' | 'following' | 'none' })}
            buttons={[
              { value: 'everyone', label: 'Everyone' },
              { value: 'following', label: 'People I follow' },
              { value: 'none', label: 'Nobody' },
            ]}
          />
          <Button icon="account-cancel-outline" style={{ alignSelf: 'flex-start', marginTop: 10 }} onPress={() => router.push('/blocked')}>
            Blocked travellers
          </Button>
          <Button icon="shield-check-outline" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/guidelines')}>
            Community guidelines
          </Button>
        </>
      ) : null}

      <Group title="Help">
        <LinkRow icon="message-text-outline" title="Send feedback" onPress={() => router.push('/feedback' as never)} />
        {ON_WEB ? null : <LinkRow icon="star-outline" title="Rate Wayfare" onPress={() => openLink(PLAY_STORE_URL)} />}
        <LinkRow icon="email-outline" title="Contact support" body={SUPPORT_EMAIL} onPress={() => openLink(`mailto:${SUPPORT_EMAIL}?subject=Wayfare%20support`)} />
        <LinkRow icon="file-document-outline" title="Privacy policy" onPress={() => openLink(PRIVACY_URL)} />
        <LinkRow icon="scale-balance" title="Terms of use" onPress={() => openLink(TERMS_URL)} />
      </Group>

      <Group title="Account and data">
        {signedIn ? (
          <ToggleRow
            icon={cloudOn ? 'cloud-check-outline' : 'cloud-off-outline'}
            title="Cloud backup"
            body={cloudOn ? 'A private copy of your journals in your account.' : ON_WEB ? 'Off: everything stays in this browser only, and a browser may clear it. Turn it on to be safe.' : `Off: everything stays on this ${DEVICE} only.`}
            value={cloudOn === true}
            onChange={v => void toggleBackup(v)}
            disabled={cloudOn === null}
          />
        ) : null}
        {user ? <LinkRow icon="logout" title="Sign out" onPress={confirmSignOut} /> : null}
        {/* Signed in, "Sign out & remove from phone" does this safely; without an account it's the only way. */}
        {!user ? (
          <LinkRow icon="cellphone-remove" title={`Remove journals from this ${DEVICE}`} body={`Deletes everything on this ${DEVICE}`} onPress={clearDeviceData} danger />
        ) : null}
        {user ? <LinkRow icon="account-remove-outline" title="Delete account" body="Removes your account and its backup" onPress={() => setDeleteOpen(true)} danger /> : null}
      </Group>

      <FromAriyoo style={{ marginTop: 24 }} />
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8, textAlign: 'center' }}>Wayfare {RUNNING_VERSION} · app.ariyoo.wayfare</Text>
      {/* For the weather kept on a moment and converted totals; the plan and budget also say it in place. */}
      <View style={{ alignItems: 'center', gap: 4, marginTop: 12 }}>
        <DataCredit of="weather" />
        <DataCredit of="rates" />
        <DataCredit of="towns" />
        <DataCredit of="map" style={{ textAlign: 'center' }} />
      </View>

      <Portal>
        {/* Lifts the dialog above the keyboard: with the longer warning, the keyboard covered "Delete forever". */}
        {deleteOpen && (
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} pointerEvents="box-none">
            <Dialog visible={deleteOpen} onDismiss={() => !deleting && setDeleteOpen(false)}>
          <Dialog.Title>Delete your account?</Dialog.Title>
          <Dialog.Content>
            <Text style={{ lineHeight: 21 }}>
              {SOCIAL_ENABLED
                ? 'This permanently deletes your account, cloud journals, photos, posts, comments, messages and board posts. It cannot be undone.'
                : `This permanently deletes your account and its backup (journeys, moments, photos, voice notes and your diary), then removes them from this ${DEVICE}. It cannot be undone.`}
            </Text>
            <DialogTextInput mode="outlined" label="Type DELETE to confirm" value={confirmText} onChangeText={setConfirmText} autoCapitalize="characters" autoCorrect={false} spellCheck={false} autoComplete="off" returnKeyType="done" onSubmitEditing={() => Keyboard.dismiss()} style={{ marginTop: 12 }} />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button mode="contained" buttonColor={colors.error} onPress={deleteAccount} loading={deleting} disabled={confirmText.trim() !== 'DELETE' || deleting}>
              Delete forever
            </Button>
          </Dialog.Actions>
            </Dialog>
          </KeyboardAvoidingView>
        )}
      </Portal>
      {signOutDialog}
    </Screen>
  );
}

