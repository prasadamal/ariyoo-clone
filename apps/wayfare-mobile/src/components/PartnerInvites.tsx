import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useAuth, useCanConnect } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCloudBackup } from '../features/sync/useCloudBackup';
import { PARTNERS_ENABLED } from '../lib/features';
import { formatDateRange } from '../lib/format';
import { getTrip } from '../lib/localDb';
import { facesFor } from '../lib/partnerFaces';
import { syncWordsNow } from '../lib/sync';
import { answerInvite, myPartnerInvites, type MyPartnerInvite } from '../lib/tripPartners';
import { userMessage } from '../lib/userMessage';
import { useAppTheme } from '../theme';
import { PersonBadge } from './PersonBadge';

/**
 * Trip Partners invites waiting for you, on the Journeys screen: Accept puts the trip in your Journeys,
 * Decline asks once more (with "don't let them invite me again"). Nothing shows when there are none.
 */
export function PartnerInvites() {
  const { user } = useAuth();
  const canConnect = useCanConnect();
  const { cloudOn, ensureBackup } = useCloudBackup();
  const toast = useToast();
  const { colors } = useAppTheme();
  const [invites, setInvites] = useState<MyPartnerInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const answering = useRef(false);

  const load = useCallback(() => {
    if (!PARTNERS_ENABLED || !user || !canConnect) return;
    myPartnerInvites().then(setInvites, () => undefined);
  }, [user, canConnect]);
  useFocusEffect(load);

  // Until it is known whether backup is on, Accept could do nothing (a tap right after opening was lost).
  if (!PARTNERS_ENABLED || !invites.length || cloudOn === null) return null;

  const answer = async (inv: MyPartnerInvite, accept: boolean, block = false) => {
    if (answering.current) return;
    answering.current = true;
    setBusy(inv.trip_id);
    try {
      // The trip comes through the cloud: with backup off (as it is at first) it would never arrive.
      if (accept && !(await ensureBackup({ title: 'Back up to join this trip?', body: 'A shared trip lives in the cloud, so cloud backup needs to be on. Your own journeys, moments, photos and routes are then saved privately to your account. You can turn backup off in Settings.', yes: 'Back up and join' }))) return;
      const outcome = await answerInvite(inv.trip_id, accept, block);
      setInvites(list => list.filter(i => i.trip_id !== inv.trip_id));
      if (outcome === 'accepted') {
        await syncWordsNow(user!.id).catch(() => false);
        const here = await getTrip(inv.trip_id);
        toast(here ? `You're a Trip Partner on ${inv.title}.` : `You're a Trip Partner on ${inv.title}. It shows up here when you have signal.`);
        if (here) router.push(`/trip/${inv.trip_id}`);
      } else if (outcome === 'gone') toast('That invite has ended.');
      else if (outcome === 'full') toast('That trip already has 10 Trip Partners.');
    } catch (e) {
      toast(userMessage(e, 'Could not answer the invite. Try again when you have signal.'));
    } finally {
      answering.current = false;
      setBusy(null);
    }
  };

  const decline = (inv: MyPartnerInvite) => {
    const owner = inv.owner_name?.split(' ')[0] || (inv.owner_username ? `@${inv.owner_username}` : 'them');
    Alert.alert('Decline the invite?', `${owner} sees the invite go away, not the word declined.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: `Decline, and don't let ${owner} invite me again`, style: 'destructive', onPress: () => void answer(inv, false, true) },
      { text: 'Decline', onPress: () => void answer(inv, false) },
    ]);
  };

  return (
    <View style={{ marginTop: 10, gap: 10 }}>
      {invites.map(inv => {
        const face = facesFor([{ user_id: inv.owner_id, display_name: inv.owner_name, username: inv.owner_username, role: 'owner' }])[inv.owner_id];
        const owner = inv.owner_name || (inv.owner_username ? `@${inv.owner_username}` : 'Someone');
        const when = [inv.destination, formatDateRange(inv.starts_on, inv.ends_on)].filter(Boolean).join(' · ');
        return (
          <View key={inv.trip_id} style={{ padding: 14, borderRadius: 18, backgroundColor: colors.primaryContainer }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <PersonBadge face={face} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 15, color: colors.onPrimaryContainer }}>{owner} invited you to be a Trip Partner</Text>
                <Text style={{ fontSize: 13, color: colors.onPrimaryContainer }} numberOfLines={2}>
                  {[inv.title, when].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
            <Text style={{ fontSize: 13, color: colors.onPrimaryContainer, marginTop: 8 }}>
              You'd add moments with your initials on them. {owner.split(' ')[0]} keeps the budget, notes and plan.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Button mode="contained" style={{ flex: 1 }} loading={busy === inv.trip_id} disabled={busy !== null} onPress={() => void answer(inv, true)}>
                Accept
              </Button>
              <Button mode="outlined" style={{ flex: 1 }} disabled={busy !== null} onPress={() => decline(inv)}>
                Decline
              </Button>
            </View>
          </View>
        );
      })}
    </View>
  );
}
