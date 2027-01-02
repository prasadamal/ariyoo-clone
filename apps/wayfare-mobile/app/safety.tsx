import * as Localization from 'expo-localization';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, Share, View } from 'react-native';
import { Button, HelperText, IconButton, Text } from 'react-native-paper';
import { TextInput } from '../src/ui/TextInput';
import { getPlace } from '../src/lib/places';
import { ALTITUDE_GUIDE, EMERGENCY_NUMBERS, MEETUP_SAFETY, TREK_CHECKLIST, emergencyNumbersFor } from '../src/content/safety';
import { useAuth, useCanConnect } from '../src/context/AuthContext';
import { useToast } from '../src/context/ToastContext';
import { journeysOnly } from '../src/lib/everydayMemories';
import { listTrips } from '../src/lib/localDb';
import { buildLiveShareUrls } from '../src/lib/liveShare';
import { getActiveTrackingTripId, getLiveShareState, startLiveSharing, stopLiveSharing } from '../src/lib/locationTask';
import type { LiveShareState } from '../src/lib/locationState';
import { heightAboveSea } from '../src/lib/seaLevel';
import {
  addContact,
  callNumber,
  cancelCheckIn,
  getCheckIn,
  getContacts,
  getSosName,
  removeContact,
  sendSms,
  setSosName,
  startCheckIn,
  type CheckIn,
  type EmergencyContact,
} from '../src/lib/safety';
import { buildCheckInMessage, buildSosMessage, STALE_FIX_MS, fixAge } from '../src/lib/sosMessage';
import { plural, tripPhase } from '../src/lib/format';
import { within } from '../src/lib/timeLimit';
import { useAppTheme } from '../src/theme';
import { Icon } from '../src/ui/Icon';
import { Notice } from '../src/ui/Notice';
import { Pill } from '../src/ui/Pill';
import { Screen } from '../src/ui/Screen';
import { SectionHeader } from '../src/ui/SectionHeader';
import { ON_COMPUTER, ON_WEB, ONLY_WHILE_OPEN, USE_YOUR_PHONE } from '../src/lib/onTheWeb';
import { userMessage } from '../src/lib/userMessage';
import { DEVICE } from '../src/lib/device';

const LIVE_HOURS = [1, 4, 12, 24, 72];
const CHECKIN_OPTIONS = [
  { minutes: 60, label: '1 h' },
  { minutes: 180, label: '3 h' },
  { minutes: 360, label: '6 h' },
  { minutes: 720, label: '12 h' },
];

function deviceCountry() {
  try {
    return Localization.getLocales()[0]?.regionCode ?? null;
  } catch {
    return null;
  }
}

export default function SafetyScreen() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const canConnect = useCanConnect();
  const toast = useToast();
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [phoneMissing, setPhoneMissing] = useState(false);
  const [name, setName] = useState('');
  const [live, setLive] = useState<LiveShareState | null>(null);
  const [liveHours, setLiveHours] = useState(4);
  const [checkIn, setCheckInState] = useState<CheckIn | null>(null);
  const [countryCode, setCountryCode] = useState<string | null>(deviceCountry());
  const [tripTitle, setTripTitle] = useState<string | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  /** While SOS looks for where you are: what sends it without waiting any longer. */
  const [sendNow, setSendNow] = useState<(() => void) | null>(null);

  // Counts every contact added or removed here: what was read before one must not take it off the screen again.
  const changes = useRef(0);
  const load = useCallback(async () => {
    let before: number;
    let kept: EmergencyContact[];
    do {
      before = changes.current;
      kept = await getContacts();
    } while (before !== changes.current);
    setContacts(kept);
    setName((await getSosName()) ?? profile?.display_name ?? '');
    setLive(await getLiveShareState());
    setCheckInState(await getCheckIn());
    // Prefer the country of the journey you are on (emergency numbers differ abroad).
    const trips = journeysOnly(await listTrips());
    const recording = await getActiveTrackingTripId();
    const current = trips.find(t => t.id === recording) ?? trips.find(t => tripPhase(t.starts_on, t.ends_on) === 'ongoing');
    setTripTitle(current?.title ?? null);
    const cc = getPlace(current?.place_key)?.countryCode;
    if (cc) setCountryCode(cc);
  }, [profile?.display_name]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // The link runs out while this screen is open: say so, instead of still offering "Stop sharing".
  const liveUntil = live?.expiresAt;
  useEffect(() => {
    if (!liveUntil) return;
    const timer = setTimeout(load, Math.max(0, new Date(liveUntil).getTime() - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [liveUntil, load]);

  const numbers = useMemo(() => emergencyNumbersFor(countryCode), [countryCode]);

  /**
   * A location for the SOS text, with the time it was taken. A fresh fix gets up to 8 seconds so
   * the message opens quickly; otherwise the last known one, which the text labels with its age.
   */
  const fix = async (enough?: Promise<null>): Promise<{ coords: Location.LocationObjectCoords; at: Date } | null> => {
    const fresh = await Promise.race([
      (async () => {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) return null;
        return within(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 8000).catch(() => null);
      })(),
      ...(enough ? [enough] : []),
    ]);
    if (fresh) return { coords: fresh.coords, at: new Date(fresh.timestamp) };
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    return last ? { coords: last.coords, at: new Date(last.timestamp) } : null;
  };

  const sosRunning = useRef(false);
  const sos = async () => {
    if (sosRunning.current) return; // one message, not one per tap
    if (!contacts.length) {
      Alert.alert('Add an emergency contact', 'SOS texts your emergency contacts with your location. Add at least one below.');
      return;
    }
    sosRunning.current = true;
    // Without reception, or with the question about the location unanswered, this can take a while: a tap ends the wait.
    const enough = new Promise<null>(resolve => setSendNow(() => () => resolve(null)));
    try {
      if (name) await setSosName(name);
      const found = await fix(enough);
      setSendNow(null);
      const c = found?.coords;
      const message = buildSosMessage({
        name: name || profile?.display_name || null,
        latitude: c?.latitude ?? null,
        longitude: c?.longitude ?? null,
        accuracyM: c?.accuracy ?? null,
        altitudeM: c ? heightAboveSea(c, Platform.OS) : null,
        at: new Date(),
        fixAt: found?.at ?? null,
        tripTitle,
        liveUrl: live ? buildLiveShareUrls(live.id).web : null,
      });
      await sendSms(contacts.map(x => x.phone), message);
    } catch (e) {
      // SOS must never fail quietly: say why, and offer the emergency number.
      Alert.alert('SOS message not opened', userMessage(e, 'Could not prepare the SOS message.'), [
        { text: `Call ${numbers.general}`, onPress: () => callNumber(numbers.general) },
        { text: 'OK', style: 'cancel' },
      ]);
    } finally {
      sosRunning.current = false;
      setSendNow(null);
    }
  };

  const confirmSos = () =>
    Alert.alert('Send SOS?', `Opens a text to ${contacts.length || 'your'} emergency contact${contacts.length === 1 ? '' : 's'} with your GPS location. In immediate danger, call ${numbers.general}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: `Call ${numbers.general}`, onPress: () => callNumber(numbers.general) },
      { text: 'Send SOS text', style: 'destructive', onPress: sos },
    ]);

  const toggling = useRef(false);
  const toggleLive = async () => {
    if (toggling.current) return; // a double tap, before the button shows it is busy
    toggling.current = true;
    setLiveBusy(true);
    let link: string | null = null;
    try {
      if (live) {
        const result = await stopLiveSharing();
        setLive(null);
        toast(
          result === 'pending'
            ? `Live location stopped on this ${DEVICE}. The link will show "sharing ended" once you are back online.`
            : 'Live location stopped'
        );
      } else {
        const state = await startLiveSharing(liveHours, tripTitle);
        setLive(state);
        link = buildLiveShareUrls(state.id).web;
      }
    } catch (e) {
      toast(userMessage(e, 'Could not update live location'));
    } finally {
      toggling.current = false;
      setLiveBusy(false);
    }
    // Sharing is on from here: "Stop sharing" doesn't wait for the share window, which may never say that it is gone.
    if (link) await sendLink(`Follow my live location on Wayfare for the next ${liveHours === 72 ? '3 days' : plural(liveHours, 'hour')}:\n${link}`);
  };

  const sendLink = (message: string) => Share.share({ message }).catch(() => toast('Your link is on, but couldn’t be sent. Tap Link to try again.'));

  const startTimer = async (minutes: number) => {
    try {
      setCheckInState(await startCheckIn(minutes, tripTitle));
      toast('Check-in reminder set');
    } catch (e) {
      toast(userMessage(e, 'Could not set reminder'));
    }
  };

  const checkInNow = async () => {
    await cancelCheckIn();
    setCheckInState(null);
    if (!contacts.length) {
      toast('Checked in ✅');
      return;
    }
    Alert.alert('Checked in ✅', 'Let your emergency contacts know you are safe?', [
      { text: 'No thanks', style: 'cancel' },
      {
        text: 'Text them',
        onPress: async () => {
          try {
            const found = await fix().catch(() => null);
            const c = found?.coords;
            // An old fix says how old it is, like the SOS text.
            const old = found && Date.now() - found.at.getTime() > STALE_FIX_MS ? ` (last known, ${fixAge(found.at, new Date())} ago)` : '';
            await sendSms(
              contacts.map(x => x.phone),
              buildCheckInMessage(name || profile?.display_name || null, tripTitle, new Date()) +
                (c ? `\nhttps://maps.google.com/?q=${c.latitude.toFixed(5)},${c.longitude.toFixed(5)}${old}` : '')
            );
          } catch (e) {
            Alert.alert('Message not opened', userMessage(e, 'Could not open your messages app.'));
          }
        },
      },
    ]);
  };

  const adding = useRef(false);
  const add = async () => {
    if (adding.current) return;
    if (!newPhone.trim()) {
      setPhoneMissing(true);
      return;
    }
    adding.current = true;
    try {
      const next = await addContact(newName, newPhone);
      changes.current += 1;
      setContacts(next);
      setNewName('');
      setNewPhone('');
    } catch (e) {
      toast(userMessage(e, 'Could not add contact'));
    } finally {
      adding.current = false;
    }
  };

  const remove = async (id: string) => {
    const next = await removeContact(id);
    changes.current += 1;
    setContacts(next);
  };

  return (
    <Screen onRefresh={load} refreshing={false}>
      <Pressable
        onPress={sendNow ?? confirmSos}
        onLongPress={sendNow ? undefined : sos}
        style={({ pressed }) => ({
          backgroundColor: colors.danger,
          borderRadius: 24,
          padding: 20,
          alignItems: 'center',
          opacity: pressed ? 0.85 : 1,
        })}
        accessibilityRole="button"
        accessibilityLabel={sendNow ? 'Finding where you are. Tap to write the SOS text now' : 'SOS. Text your emergency contacts your location'}
      >
        <Icon name="alarm-light-outline" size={40} color="#fff" />
        <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900', marginTop: 4 }}>SOS</Text>
        <Text style={{ color: '#ffffffe6', textAlign: 'center', marginTop: 4 }}>
          {sendNow
            ? 'Finding where you are… Tap to write the text now, without waiting.'
            : `Texts ${contacts.length ? `${contacts.length} contact${contacts.length === 1 ? '' : 's'}` : 'your contacts'} your GPS location${live ? ' and live link' : ''}`}
        </Text>
      </Pressable>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {/* Numbers only, so all three fit on a small phone (with large text they go onto a second line: a number is never cut off); the icons and the line below say which is which. */}
        <Button mode="contained-tonal" icon="phone" style={{ flexGrow: 1 }} labelStyle={{ marginLeft: 22, marginRight: 14 }} onPress={() => callNumber(numbers.general)} accessibilityLabel={`Call ${numbers.general}, emergency`}>
          {numbers.general}
        </Button>
        {numbers.ambulance && numbers.ambulance !== numbers.general ? (
          <Button mode="contained-tonal" icon="ambulance" style={{ flexGrow: 1 }} labelStyle={{ marginLeft: 22, marginRight: 14 }} onPress={() => callNumber(numbers.ambulance as string)} accessibilityLabel={`Call ${numbers.ambulance}, ambulance`}>
            {numbers.ambulance}
          </Button>
        ) : null}
        {numbers.tourist ? (
          <Button mode="contained-tonal" icon="account-tie-hat-outline" style={{ flexGrow: 1 }} labelStyle={{ marginLeft: 22, marginRight: 14 }} onPress={() => callNumber(numbers.tourist as string)} accessibilityLabel={`Call ${numbers.tourist}, tourist helpline`}>
            {numbers.tourist}
          </Button>
        ) : null}
      </View>
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>
        {numbers.country === 'Anywhere' ? 'International emergency number' : `Emergency numbers for ${numbers.country}`}
        {numbers.tourist ? ' · tourist helpline' : ''}. Change country:
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
        {Object.entries(EMERGENCY_NUMBERS).map(([cc, n]) => (
          <Pill key={cc} label={n.country} selected={countryCode === cc} onPress={() => setCountryCode(cc)} />
        ))}
      </View>
      <View style={{ marginTop: 10 }}>
        <Notice
          tone="warning"
          icon="signal-cellular-outline"
          text="What works where: SOS opens your own SMS app with your location, and calls use your phone; both need mobile signal, not internet. The live link needs internet. Wayfare doesn’t alert emergency services or send anything for you, and can’t when your phone has no signal."
        />
      </View>

      <SectionHeader title="Live location" subtitle="A private link for family and friends — no app needed" />
      {ON_COMPUTER && !live ? (
        <Notice tone="info" icon="cellphone" text={USE_YOUR_PHONE.live} />
      ) : canConnect ? (
        <>
          {live ? (
            <Notice
              tone="success"
              icon="broadcast"
              text={`${ON_WEB ? `${ONLY_WHILE_OPEN.live} ` : ''}Sharing until ${new Date(live.expiresAt).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}. Updates about once a minute while moving.`}
            />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {LIVE_HOURS.map(h => (
                <Pill key={h} label={h === 72 ? '3 days' : `${h} h`} selected={liveHours === h} onPress={() => setLiveHours(h)} />
              ))}
            </View>
          )}
          {ON_WEB && !live ? <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: 8 }}>{ONLY_WHILE_OPEN.live}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button mode={live ? 'outlined' : 'contained'} icon={live ? 'stop-circle-outline' : 'broadcast'} onPress={toggleLive} loading={liveBusy} disabled={liveBusy} style={{ flex: 1 }}>
              {live ? 'Stop sharing' : `Share live for ${liveHours === 72 ? '3 days' : `${liveHours} h`}`}
            </Button>
            {live ? (
              <Button mode="contained-tonal" icon="share-variant" onPress={() => sendLink(`Follow my live location on Wayfare:\n${buildLiveShareUrls(live.id).web}`)}>
                Link
              </Button>
            ) : null}
          </View>
        </>
      ) : (
        <Notice tone="info" text="Live location links need a free Wayfare account. SOS texts and check-ins work without one." />
      )}

      <SectionHeader title="Check-in timer" subtitle={`A reminder to tell your people you are OK, and a nudge to send SOS if you don't. ${ON_WEB ? ONLY_WHILE_OPEN.checkIn : 'Android may show it a few minutes late.'}`} />
      {checkIn ? (
        <View style={{ padding: 14, borderRadius: 16, backgroundColor: colors.secondaryContainer }}>
          <Text style={{ color: colors.onSecondaryContainer, fontWeight: '700' }}>
            Check in by {new Date(checkIn.dueAt).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', weekday: 'short' })}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button mode="contained" icon="check-circle-outline" onPress={checkInNow} style={{ flex: 1 }}>
              I'm safe
            </Button>
            <Button
              onPress={async () => {
                try {
                  await cancelCheckIn();
                  setCheckInState(null);
                } catch (e) {
                  Alert.alert('Timer not cancelled', userMessage(e, 'Could not cancel the check-in timer. Try again.'));
                }
              }}
            >
              Cancel
            </Button>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CHECKIN_OPTIONS.map(o => (
            <Button key={o.minutes} mode="outlined" icon="timer-outline" onPress={() => startTimer(o.minutes)}>
              {o.label}
            </Button>
          ))}
        </View>
      )}

      <SectionHeader title="Emergency contacts" subtitle={`Stored only on this ${DEVICE}`} />
      {/* Saved as it is typed: leaving the screen straight after typing (no blur) used to lose it. */}
      <TextInput
        mode="outlined"
        dense
        label="Your name in SOS messages"
        value={name}
        onChangeText={t => {
          setName(t);
          setSosName(t).catch(() => undefined);
        }}
        maxLength={60}
        style={{ marginBottom: 8 }}
      />
      {contacts.map(c => (
        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <Icon name="account-heart-outline" size={20} color={colors.primary} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ fontWeight: '700' }}>{c.name}</Text>
            {/* Saved without a name, the number is the name: shown once. */}
            {c.name !== c.phone ? <Text style={{ color: colors.muted }}>{c.phone}</Text> : null}
          </View>
          <IconButton icon="phone-outline" onPress={() => callNumber(c.phone)} accessibilityLabel={`Call ${c.name}`} />
          <IconButton
            icon="delete-outline"
            // An emergency contact is too important to lose to a stray tap: ask first.
            onPress={() =>
              Alert.alert('Remove this contact?', `${c.name} won\u2019t get your SOS messages any more.`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => remove(c.id) },
              ])
            }
            accessibilityLabel={`Remove ${c.name}`}
          />
        </View>
      ))}
      {contacts.length < 5 ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput mode="outlined" dense label="Name" value={newName} onChangeText={setNewName} maxLength={60} style={{ flex: 1 }} />
            <TextInput mode="outlined" dense label="Phone" value={newPhone} onChangeText={t => { setNewPhone(t); if (t.trim()) setPhoneMissing(false); }} keyboardType="phone-pad" maxLength={20} style={{ flex: 1.2 }} error={phoneMissing} />
          </View>
          {phoneMissing ? <HelperText type="error" visible style={{ marginTop: -6 }}>Add their phone number to save this contact.</HelperText> : null}
          <Button mode="outlined" icon="account-plus-outline" onPress={add}>
            Add contact
          </Button>
        </View>
      ) : null}

      <SectionHeader title="Altitude sickness" subtitle="General guidance — not medical advice" />
      <Text style={{ color: colors.onSurfaceVariant, lineHeight: 20, marginBottom: 8 }}>{ALTITUDE_GUIDE.intro}</Text>
      {ALTITUDE_GUIDE.rules.map(r => (
        <View key={r} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
          <Icon name="check" size={16} color={colors.secondary} />
          <Text style={{ flex: 1 }}>{r}</Text>
        </View>
      ))}
      <Text style={{ fontWeight: '700', marginTop: 8 }}>Mild symptoms (AMS)</Text>
      <Text style={{ color: colors.onSurfaceVariant, marginBottom: 8 }}>{ALTITUDE_GUIDE.ams.join(' · ')}</Text>
      <Notice tone="error" icon="alert-octagon-outline" text={`${ALTITUDE_GUIDE.danger.join('. ')}. ${ALTITUDE_GUIDE.dangerAdvice}`} />

      <SectionHeader title="Before every trek" />
      {TREK_CHECKLIST.map(item => (
        <View key={item} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
          <Icon name="checkbox-marked-circle-outline" size={16} color={colors.primary} />
          <Text style={{ flex: 1 }}>{item}</Text>
        </View>
      ))}
      <SectionHeader title="Meeting new travellers" />
      {MEETUP_SAFETY.map(item => (
        <View key={item} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
          <Icon name="shield-check-outline" size={16} color={colors.secondary} />
          <Text style={{ flex: 1 }}>{item}</Text>
        </View>
      ))}
    </Screen>
  );
}
