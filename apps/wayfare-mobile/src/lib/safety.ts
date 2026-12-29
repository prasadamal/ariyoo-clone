import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SMS from 'expo-sms';
import { Linking, Platform } from 'react-native';
import { uuid } from './id';
import { createJournalGate } from './journalGate';
import { cancelLocal, scheduleLocal } from './notifications';
import { linkProblem, openLink } from './openLink';

const CONTACTS_KEY = 'wayfare_emergency_contacts_v1';
const CHECKIN_KEY = 'wayfare_checkin_v1';
const NAME_KEY = 'wayfare_sos_name_v1';

export type EmergencyContact = { id: string; name: string; phone: string };
export type CheckIn = { dueAt: string; label: string | null; notificationIds: string[] };

export async function getContacts(): Promise<EmergencyContact[]> {
  try {
    const raw = await AsyncStorage.getItem(CONTACTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addContact(name: string, phone: string) {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (cleaned.replace(/\D/g, '').length < 6) throw new Error('Enter a valid phone number (with country code if abroad).');
  const list = await getContacts();
  // The same number twice would text it twice in an SOS (and a double tap on Add did exactly that).
  const digits = (p: string) => p.replace(/\D/g, '').slice(-10);
  if (list.some(c => digits(c.phone) === digits(cleaned))) throw new Error('That number is already one of your contacts.');
  if (list.length >= 5) throw new Error('You can save up to 5 emergency contacts.');
  const next = [...list, { id: uuid(), name: name.trim() || cleaned, phone: cleaned }];
  await AsyncStorage.setItem(CONTACTS_KEY, JSON.stringify(next));
  return next;
}

export async function removeContact(id: string) {
  const next = (await getContacts()).filter(c => c.id !== id);
  await AsyncStorage.setItem(CONTACTS_KEY, JSON.stringify(next));
  return next;
}

export async function getSosName() {
  return AsyncStorage.getItem(NAME_KEY);
}

export async function setSosName(name: string) {
  await AsyncStorage.setItem(NAME_KEY, name.trim());
}

/** Opens the SMS composer pre-filled for all contacts (the traveller taps send). */
export async function sendSms(phones: string[], message: string) {
  if (await SMS.isAvailableAsync()) {
    const { result } = await SMS.sendSMSAsync(phones, message);
    return result;
  }
  const sep = Platform.OS === 'ios' ? '&' : '?';
  const url = `sms:${phones.join(',')}${sep}body=${encodeURIComponent(message)}`;
  try {
    await Linking.openURL(url);
  } catch {
    // No messaging app: say so plainly (the SOS screen offers a call instead).
    throw new Error(linkProblem(url));
  }
  return 'unknown';
}

/** Dials a number; on a phone that can't call, says so instead of doing nothing. */
export async function callNumber(number: string) {
  await openLink(`tel:${number}`);
}

export async function getCheckIn(): Promise<CheckIn | null> {
  try {
    const raw = await AsyncStorage.getItem(CHECKIN_KEY);
    return raw ? (JSON.parse(raw) as CheckIn) : null;
  } catch {
    return null;
  }
}

/**
 * One change to the check-in at a time. Two quick taps used to set two pairs of reminders and save only the
 * second, so "Overdue check-in" still rang after you had said you were safe.
 */
const withCheckInLock = createJournalGate();

/** Schedules a reminder at the check-in time and a louder one 30 minutes after. */
export function startCheckIn(minutes: number, label: string | null) {
  return withCheckInLock(async () => {
    await cancelSavedCheckIn();
    const due = new Date(Date.now() + minutes * 60_000);
    const notificationIds: string[] = [];
    try {
      notificationIds.push(await scheduleLocal({
        title: 'Time to check in',
        body: `${label ? `${label}: ` : ''}let your people know you are safe.`,
        at: due,
        url: '/safety',
        channelId: 'safety',
      }));
      notificationIds.push(await scheduleLocal({
        title: 'Overdue check-in',
        body: 'You have not checked in. Tap to check in — or send an SOS if you need help.',
        at: new Date(due.getTime() + 30 * 60_000),
        url: '/safety',
        channelId: 'safety',
      }));
      const state: CheckIn = { dueAt: due.toISOString(), label, notificationIds };
      await AsyncStorage.setItem(CHECKIN_KEY, JSON.stringify(state));
      return state;
    } catch (e) {
      // Not set after all: a reminder left behind would ring with no check-in in the app to cancel.
      for (const id of notificationIds) await cancelLocal(id);
      throw e;
    }
  });
}

/** Only while holding the lock. */
async function cancelSavedCheckIn() {
  const current = await getCheckIn();
  for (const id of current?.notificationIds ?? []) await cancelLocal(id);
  await AsyncStorage.removeItem(CHECKIN_KEY);
}

export function cancelCheckIn() {
  return withCheckInLock(cancelSavedCheckIn);
}

/** Forgets emergency contacts, the SOS name and any check-in (when journals are removed from this phone). */
export async function clearSafetyData() {
  await cancelCheckIn().catch(() => undefined);
  await AsyncStorage.multiRemove([CONTACTS_KEY, NAME_KEY, CHECKIN_KEY]);
}
