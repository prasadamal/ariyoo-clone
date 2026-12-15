import * as LocalAuthentication from 'expo-local-authentication';
import { router } from 'expo-router';
import { getDiaryReminder, hourLabel, REMINDER_HOURS, setDiaryReminder, type DiaryReminder } from '../src/lib/diaryReminder';
import { setTelemetryEnabled, telemetryEnabled } from '../src/lib/telemetry';
import { ChipSelect } from '../src/ui/ChipSelect';
import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActivityIndicator, Button, Dialog, Portal, SegmentedButtons, Switch, Text } from 'react-native-paper';
import { TextInput } from '../src/ui/TextInput';
import { PRIVACY_URL, RUNNING_VERSION, SUPPORT_EMAIL, TERMS_URL } from '../src/config';
import { useAppLock } from '../src/context/AppLockContext';
import { useAuth, useCanConnect } from '../src/context/AuthContext';
import { useSync } from '../src/context/SyncContext';
import { ask, useCloudBackup } from '../src/features/sync/useCloudBackup';
import { useWayfareTheme, type ThemeMode } from '../src/context/ThemeContext';
import { useToast } from '../src/context/ToastContext';
import { timeAgoPhrase } from '../src/lib/format';
import { stopDeviceActivity } from '../src/lib/deviceActivity';
import { wipeDevice } from '../src/lib/wipeDevice';
import { backupLabel, backupState, signOutMessage } from '../src/lib/backupStatus';
import { disablePush, enablePush, forgetPushToken, getPushPreference, type PushPreference } from '../src/lib/notifications';
import { setLocalOwner } from '../src/lib/sync';
import { deleteMyAccount, updateMyProfile } from '../src/social/profiles';
import { revokeAppleBeforeDelete } from '../src/lib/appleSignIn';
import { useAppTheme } from '../src/theme';
import { Icon } from '../src/ui/Icon';
import { Notice } from '../src/ui/Notice';
import { Screen } from '../src/ui/Screen';
import { SectionHeader } from '../src/ui/SectionHeader';
import { CREW_ENABLED, SOCIAL_ENABLED } from '../src/lib/features';
import { cleanUpiId, isValidUpiId } from '../src/lib/upi';
import { getUpiIds, MY_UPI, setUpiId } from '../src/lib/upiIds';
import { packingNudgesActive, setPackingNudgesEnabled } from '../src/lib/packingReminders';
import { journeysOnly } from '../src/lib/everydayMemories';
import { listTrips } from '../src/lib/localDb';
import { FromAriyoo } from '../src/ui/FromAriyoo';
import { userMessage } from '../src/lib/userMessage';
import { openLink } from '../src/lib/openLink';
import { canCopyToGallery, saveCameraPhotosEnabled, setSaveCameraPhotosEnabled } from '../src/lib/saveToGallery';

function ToggleRow({ icon, title, body, value, onChange, disabled }: { icon: string; title: string; body: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <Icon name={icon} size={22} color={colors.onSurfaceVariant} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>{body}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={title} />
    </View>
  );
}

export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const toast = useToast();
  const [reminder, setReminder] = useState<DiaryReminder>({ on: false, hour: 21 });
  const [myUpi, setMyUpi] = useState('');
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
  const [upiOpen, setUpiOpen] = useState(false);
  const [upiDraft, setUpiDraft] = useState('');
  useEffect(() => {
    getUpiIds().then(ids => setMyUpi(ids[MY_UPI] ?? '')).catch(() => undefined);
  }, []);
  const [telemetryOn, setTelemetryOn] = useState(true);
  useEffect(() => {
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
  const { syncing, syncNow, pending, lastSyncAt, lastErrors, setCloudOn } = useSync();
  const { cloudOn, ensureBackup } = useCloudBackup();
  const toggleBackup = async (on: boolean) => {
    if (on) return void (await ensureBackup());
    const off = await ask('Turn off cloud backup?', 'New journeys, moments and photos stay on this phone only. What is already backed up stays in your account until you delete the account.', 'Turn off', 'Keep on');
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

  const toggleLock = async (on: boolean) => {
    try {
      const ok = await setLock(on);
      if (ok || !on) return;
      // Not switched on: either the phone has no screen lock at all, or the person cancelled the check.
      const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
      if (level === LocalAuthentication.SecurityLevel.NONE) toast('Set a screen lock (PIN, pattern, fingerprint or face) on this phone first.');
    } catch (e) {
      toast(userMessage(e, 'Could not change the lock'));
    }
  };

  const backup = { syncing, errors: lastErrors, pending, lastSyncAt };
  const backupVerified = backupState(backup) === 'verified';

  const signOutKeep = async () => {
    try { await forgetPushToken(); await signOut(); }
    catch (e) { toast(userMessage(e, 'Could not sign out. Retry.')); }
  };

  // Removing journals is only offered once a backup is verified; otherwise "keep" is the safe choice
  // and "Sync first" lets the traveller verify before trying again.
  // The sign-out box follows the backup as it runs: "still running" turns into "backed up" (and the
  // option to remove journals from this phone appears) without closing and reopening it.
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const confirmSignOut = () => setSignOutOpen(true);
  const signOutAndWipe = async () => {
    setSignOutBusy(true);
    try { await forgetPushToken(); await signOut({ wipeLocal: true }); }
    catch (e) { toast(userMessage(e, 'Could not sign out and clear this device. Retry.')); }
    finally { setSignOutBusy(false); }
  };
  const signOutDialog = (
    <Portal>
      <Dialog visible={signOutOpen} onDismiss={() => !signOutBusy && setSignOutOpen(false)}>
        <Dialog.Title>Sign out?</Dialog.Title>
        <Dialog.Content>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {syncing ? <ActivityIndicator size={18} color={colors.primary} /> : <Icon name={backupVerified ? 'cloud-check-outline' : 'cloud-alert-outline'} size={20} color={backupVerified ? colors.success : colors.warning} />}
            <Text style={{ flex: 1, lineHeight: 20 }}>{cloudOn === false ? 'Cloud backup is off, so your journals are only on this phone. Back up first, or keep them here.' : signOutMessage(backup)}</Text>
          </View>
        </Dialog.Content>
        <View style={{ paddingHorizontal: 24, paddingBottom: 20, gap: 8 }}>
          {!backupVerified ? (
            <Button mode="contained" icon="cloud-sync-outline" loading={syncing} disabled={syncing || signOutBusy} onPress={() => void (cloudOn ? syncNow() : ensureBackup())}>
              {syncing ? 'Backing up…' : 'Back up now'}
            </Button>
          ) : null}
          <Button mode={backupVerified ? 'contained' : 'outlined'} disabled={signOutBusy} onPress={() => { setSignOutOpen(false); void signOutKeep(); }}>
            Sign out, keep journals here
          </Button>
          {backupVerified ? (
            <Button mode="outlined" textColor={colors.danger} loading={signOutBusy} disabled={signOutBusy} onPress={signOutAndWipe}>
              Sign out & remove from phone
            </Button>
          ) : null}
          <Button disabled={signOutBusy} onPress={() => setSignOutOpen(false)}>Cancel</Button>
        </View>
      </Dialog>
    </Portal>
  );

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      // iPhone, Sign in with Apple: Apple confirms once so Wayfare's Apple sign-in is revoked too.
      if ((await revokeAppleBeforeDelete(user?.app_metadata?.providers)) === 'cancelled') {
        Alert.alert('Account not deleted', 'Confirm with Apple to delete your account. Nothing was deleted.');
        return;
      }
      await forgetPushToken();
      await stopDeviceActivity();
      await deleteMyAccount();
      await wipeDevice();
      await setLocalOwner(null);
      setDeleteOpen(false);
      Alert.alert('Account deleted', 'Your Wayfare account, its cloud journals, photos and voice notes have been permanently deleted.');
      // Signing out rebuilds the screens; AuthRouteGuard then shows sign-in.
    } catch (e) {
      Alert.alert('Account not deleted yet', userMessage(e, 'Could not delete the account. Check your connection and try again.'));
    } finally {
      setDeleting(false);
    }
  };

  const clearDeviceData = () =>
    Alert.alert('Remove journals from this phone?', backupVerified ? 'This deletes every trip, photo and voice note on this device, plus your emergency contacts and other details saved here. Your backup stays in your account.' : 'Your backup isn’t verified yet, so anything not synced will be lost for good. This deletes every trip, photo and voice note on this device, plus your emergency contacts and other details saved here.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await stopDeviceActivity();
            await wipeDevice();
            toast('Removed from this phone');
          } catch (e) {
            toast(userMessage(e, 'Could not remove this device’s journals. Retry.'));
          }
        },
      },
    ]);

  return (
    <Screen>
      <SectionHeader title="Appearance" style={{ marginTop: 0 }} />
      <SegmentedButtons
        value={mode}
        onValueChange={v => setMode(v as ThemeMode)}
        buttons={[
          { value: 'system', label: 'Auto', icon: 'theme-light-dark' },
          { value: 'light', label: 'Light', icon: 'white-balance-sunny' },
          { value: 'dark', label: 'Dark', icon: 'weather-night' },
        ]}
      />

      {/* Android 10 and older would need storage access for this, which Wayfare doesn't ask for. */}
      {canCopyToGallery() ? (
        <>
          <SectionHeader title="Photos" />
          <ToggleRow
            icon="image-move"
            title="Save photos I take to my gallery"
            body="Photos you take in Wayfare are copied to your phone's gallery when you save the moment. Photos you remove first are not."
            value={galleryCopy}
            onChange={toggleGalleryCopy}
          />
        </>
      ) : null}

      <SectionHeader title="Security" />
      <ToggleRow icon="fingerprint" title="App lock" body="Ask for your fingerprint, face or phone PIN to open your journal." value={lockEnabled} onChange={toggleLock} />
      {/* Reminders and check-in alerts are scheduled on the phone and need no push. Push only carries
          crew and social updates, so the switch shows only when one of them is on. */}
      {CREW_ENABLED || SOCIAL_ENABLED ? (
        <ToggleRow
          icon="bell-outline"
          title="Push notifications"
          body="Crew and travel-friend updates."
          value={push === 'on'}
          onChange={togglePush}
          disabled={!canConnect}
        />
      ) : null}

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

      <SectionHeader title="Backup & sync" />
      {offlineMode ? (
        <Notice tone="info" text="This build runs in offline journal mode (cloud not configured). Everything stays on this phone." />
      ) : guest || !user ? (
        <>
          <Notice tone="warning" text="Your journeys and diary live only on this phone. Sign in with Google to back them up and use them on another phone." />
          <Button mode="contained" onPress={() => router.push('/login')}>
            Sign in
          </Button>
        </>
      ) : (
        <>
          <ToggleRow
            icon={cloudOn ? 'cloud-check-outline' : 'cloud-off-outline'}
            title="Cloud backup"
            body={cloudOn ? 'Your journals back up to your account by themselves, privately.' : 'Off: everything stays on this phone only. Turn on to keep a private copy in your account.'}
            value={cloudOn === true}
            onChange={v => void toggleBackup(v)}
            disabled={cloudOn === null}
          />
          {cloudOn ? (
            <>
              <Text style={{ color: colors.onSurfaceVariant }}>
                {backupLabel(backup)}
                {lastSyncAt ? ` · last sync ${timeAgoPhrase(lastSyncAt)}` : ''}
              </Text>
              {lastErrors.length ? <Notice tone="error" text={lastErrors.slice(0, 2).join(' · ')} /> : null}
              <Button mode="outlined" icon="cloud-sync-outline" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => syncNow()} loading={syncing} disabled={syncing}>
                Sync now
              </Button>
            </>
          ) : null}
        </>
      )}
      <Button icon="cellphone-remove" textColor={colors.muted} style={{ alignSelf: 'flex-start', marginTop: 4 }} onPress={clearDeviceData}>
        Remove journals from this phone
      </Button>

      <SectionHeader title="Reminders" />
      <ToggleRow
        icon="notebook-edit-outline"
        title="Daily reminder"
        body={reminder.on ? `Every day at ${hourLabel(reminder.hour)}, a nudge to write today's page.` : 'A gentle nudge each evening to write today\'s page.'}
        value={reminder.on}
        onChange={on => changeReminder({ ...reminder, on })}
      />
      {reminder.on ? (
        <ChipSelect
          options={REMINDER_HOURS.map(h => ({ value: String(h), label: hourLabel(h) }))}
          value={String(reminder.hour)}
          onChange={h => changeReminder({ ...reminder, hour: Number(h) })}
        />
      ) : null}
      <ToggleRow
        icon="bag-checked"
        title="Packing reminders"
        body="3 days before a journey and the evening before: what's left to pack, with a tip from the forecast."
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

      {CREW_ENABLED ? (<>
      <SectionHeader title="Payments" />
      {/* Your UPI ID: used by "Request" in a journey's Settle up (crew). Saved on this phone only. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="cellphone-arrow-down" size={22} color={colors.onSurfaceVariant} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '600' }}>Your UPI ID</Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{myUpi || 'Add it so friends can pay you back from a link.'}</Text>
        </View>
        <Button compact onPress={() => { setUpiDraft(myUpi); setUpiOpen(true); }}>{myUpi ? 'Change' : 'Add'}</Button>
      </View>
      <Portal>
        <Dialog visible={upiOpen} onDismiss={() => setUpiOpen(false)}>
          <Dialog.Title>Your UPI ID</Dialog.Title>
          <Dialog.Content>
            <TextInput mode="outlined" label="UPI ID" placeholder="name@okaxis" value={upiDraft} onChangeText={setUpiDraft} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" error={!!upiDraft.trim() && !isValidUpiId(upiDraft)} />
          </Dialog.Content>
          <Dialog.Actions>
            {myUpi ? <Button textColor={colors.danger} onPress={async () => { await setUpiId(MY_UPI, null); setMyUpi(''); setUpiOpen(false); }}>Remove</Button> : null}
            <Button onPress={() => setUpiOpen(false)}>Cancel</Button>
            <Button mode="contained" disabled={!isValidUpiId(upiDraft)} onPress={async () => { const id = cleanUpiId(upiDraft); await setUpiId(MY_UPI, id); setMyUpi(id); setUpiOpen(false); }}>Save</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      </>) : null}

      <SectionHeader title="Help us improve" />
      <ToggleRow
        icon="chart-box-outline"
        title="Share usage & crash reports"
        body="Counts (like “a moment was added”) and error reports, linked to a random ID for this install, not your account. Never your words, photos or places."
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
      <Button icon="message-text-outline" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/feedback' as never)}>
        Send feedback
      </Button>

      <SectionHeader title="About" />
      <Button icon="file-document-outline" style={{ alignSelf: 'flex-start' }} onPress={() => openLink(PRIVACY_URL)}>
        Privacy policy
      </Button>
      <Button icon="scale-balance" style={{ alignSelf: 'flex-start' }} onPress={() => openLink(TERMS_URL)}>
        Terms of use
      </Button>
      <Button icon="email-outline" style={{ alignSelf: 'flex-start' }} onPress={() => openLink(`mailto:${SUPPORT_EMAIL}?subject=Wayfare%20support`)}>
        Contact support
      </Button>

      {user ? (
        <>
          <SectionHeader title="Account" />
          <Text style={{ color: colors.muted }}>{user.email}</Text>
          <Button mode="outlined" icon="logout" style={{ marginTop: 10 }} onPress={confirmSignOut}>
            Sign out
          </Button>
          <Button textColor={colors.error} icon="account-remove-outline" style={{ marginTop: 6 }} onPress={() => setDeleteOpen(true)}>
            Delete account
          </Button>
        </>
      ) : null}

      <FromAriyoo style={{ marginTop: 24 }} />
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8, textAlign: 'center' }}>Wayfare {RUNNING_VERSION} · app.ariyoo.wayfare</Text>

      <Portal>
        <Dialog visible={deleteOpen} onDismiss={() => !deleting && setDeleteOpen(false)}>
          <Dialog.Title>Delete your account?</Dialog.Title>
          <Dialog.Content>
            <Text style={{ lineHeight: 21 }}>
              This permanently deletes your account, cloud journals, photos, posts, comments, messages and board posts. It cannot be undone.
            </Text>
            <TextInput mode="outlined" label='Type "DELETE" to confirm' value={confirmText} onChangeText={setConfirmText} autoCapitalize="characters" style={{ marginTop: 12 }} />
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
      </Portal>
      {signOutDialog}
    </Screen>
  );
}

