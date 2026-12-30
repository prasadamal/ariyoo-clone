import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Share, View } from 'react-native';
import { ActivityIndicator, Button, Switch, Text } from 'react-native-paper';
import { PersonBadge } from '../../components/PersonBadge';
import { PLAY_STORE_URL } from '../../config';
import { useSync } from '../../context/SyncContext';
import { useToast } from '../../context/ToastContext';
import { cleanHandle, loadCrew, personName, validHandle, type CrewPerson } from '../../lib/crew';
import type { LocalTrip } from '../../lib/localDb';
import { facesFor } from '../../lib/partnerFaces';
import { supabase } from '../../lib/supabase';
import { syncWordsNow } from '../../lib/sync';
import {
  cancelInvite,
  invitePartner,
  leaveAsPartner,
  partnerLineOn,
  partnerStatusLine,
  previewPartner,
  removePartner,
  setPartnerLineOn,
  setPartnersPaused,
  waitingInvites,
  type PartnerPreview,
  type WaitingInvite,
} from '../../lib/tripPartners';
import { userMessage } from '../../lib/userMessage';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';
import { Sheet, SheetTextInput } from '../../ui/Sheet';

const ROLE_WORD: Record<string, string> = { owner: 'Owner', admin: 'Admin', member: 'Member', partner: 'Partner' };

function RoleTag({ role }: { role: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.primaryContainer }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.onPrimaryContainer }}>{ROLE_WORD[role] ?? role}</Text>
    </View>
  );
}

function daysAgo(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? 'invited today' : days === 1 ? 'invited yesterday' : `invited ${days} days ago`;
}

/**
 * Trip Partners, from Share or from the people count on the cover.
 *   The owner: everyone with their initials, waiting invites, inviting by username, removing, pausing.
 *   A partner: everyone in the trip, and leaving.
 */
export function TripPartnersSheet({
  trip,
  myId,
  visible,
  onDismiss,
  onChanged,
  onLeft,
}: {
  trip: LocalTrip;
  myId: string | null;
  visible: boolean;
  onDismiss: () => void;
  onChanged: (people: CrewPerson[]) => void;
  onLeft: () => void;
}) {
  const { colors } = useAppTheme();
  const toast = useToast();
  const { syncNow } = useSync();
  const owner = !trip.owner_id;
  const [people, setPeople] = useState<CrewPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [waiting, setWaiting] = useState<WaitingInvite[]>([]);
  const [paused, setPaused] = useState(false);
  const [lineOn, setLineOn] = useState(true);
  const [handle, setHandle] = useState('');
  const [preview, setPreview] = useState<PartnerPreview | null | undefined>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  // The page hands over a new function each time it is drawn, and it is drawn anew after every load. Were it
  // among what `load` depends on, an open sheet would ask the server again and again without end.
  const tellPage = useRef(onChanged);
  tellPage.current = onChanged;

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const list = await loadCrew(trip.id);
      setPeople(list);
      tellPage.current(list);
      if (owner) {
        setWaiting(await waitingInvites(trip.id).catch(() => []));
        const row = await supabase?.from('trips').select('partners_paused').eq('id', trip.id).maybeSingle();
        setPaused(Boolean((row?.data as { partners_paused?: boolean } | null)?.partners_paused));
        setLineOn(await partnerLineOn(trip.id));
      }
    } catch {
      setFailed(true);
    }
  }, [trip.id, owner]);

  useEffect(() => {
    if (visible) void load();
    else {
      setHandle('');
      setPreview(null);
    }
  }, [visible, load]);

  // The answer for the username being typed: who it is, or why they can't be invited.
  const clean = cleanHandle(handle);
  useEffect(() => {
    if (!owner || !validHandle(clean)) {
      setPreview(null);
      return;
    }
    const turn = ++asked.current;
    setPreview(undefined);
    const timer = setTimeout(() => {
      previewPartner(trip.id, clean).then(
        p => turn === asked.current && setPreview(p),
        e => {
          if (turn !== asked.current) return;
          setPreview(null);
          toast(userMessage(e, 'Could not look up that username. Try again when you have signal.'));
        }
      );
    }, 350);
    return () => clearTimeout(timer);
  }, [owner, clean, trip.id, toast]);

  const faces = facesFor(people ?? []);
  const partners = (people ?? []).filter(p => p.role === 'partner');

  const invite = async () => {
    if (busy || preview?.status !== 'ok') return;
    setBusy(true);
    try {
      const sent = await invitePartner(trip.id, clean);
      if (sent.status === 'ok') {
        toast(`Invited ${sent.display_name || `@${sent.username}`}. They accept in their own Wayfare.`);
        setHandle('');
        await load();
      } else setPreview(sent);
    } catch (e) {
      toast(userMessage(e, 'Could not send the invite. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = (p: CrewPerson) => {
    const name = personName(p);
    const go = (keep: boolean) => async () => {
      try {
        await removePartner(trip.id, p.user_id, keep);
        toast(keep ? `${name} is removed. Their moments stay in the trip.` : `${name} is removed. Their moments moved to their own journal.`);
        await load();
        void syncNow();
      } catch (e) {
        toast(userMessage(e, 'Could not remove them. Try again.'));
      }
    };
    Alert.alert(`Remove ${name}?`, `${name} stops seeing ${trip.title}. Their moments can stay in the trip, or move to their own journal.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take their moments out', onPress: go(false) },
      { text: 'Remove, keep moments', style: 'destructive', onPress: go(true) },
    ]);
  };

  const leave = () => {
    const go = (deleteMoments: boolean) => async () => {
      try {
        // What is still on its way goes up first, so it stays in the trip with the rest.
        if (!deleteMoments && myId) await syncWordsNow(myId).catch(() => false);
        await leaveAsPartner(trip.id, deleteMoments);
        onDismiss();
        onLeft();
      } catch (e) {
        toast(userMessage(e, 'Could not leave the trip. Try again when you have signal.'));
      }
    };
    Alert.alert(`Leave ${trip.title}?`, 'You stop seeing this trip. Your moments can stay in it, or be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete my moments', style: 'destructive', onPress: go(true) },
      { text: 'Keep them, leave', onPress: go(false) },
    ]);
  };

  const sendWayfare = () =>
    Share.share({ message: `I'd like to add you to our trip on Wayfare. Get it here, then send me your username: ${PLAY_STORE_URL}` }).catch(() => undefined);

  const row = (p: CrewPerson) => (
    <View key={p.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      {faces[p.user_id] ? <PersonBadge face={faces[p.user_id]} size={40} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600', fontSize: 15 }} numberOfLines={1}>
          {personName(p)}
          {p.user_id === myId ? <Text style={{ color: colors.muted, fontWeight: '400' }}> (you)</Text> : null}
        </Text>
        {p.username ? <Text style={{ color: colors.muted, fontSize: 12.5 }}>@{p.username}</Text> : null}
      </View>
      <RoleTag role={p.role} />
      {owner && p.role === 'partner' ? (
        <Pressable onPress={() => remove(p)} accessibilityRole="button" accessibilityLabel={`Remove ${personName(p)}`} hitSlop={8} style={{ padding: 6 }}>
          <Icon name="account-remove-outline" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <Sheet
      visible={visible}
      onDismiss={onDismiss}
      title="Trip Partners"
      subtitle={owner ? 'Up to 10 partners. They add moments with their initials on them, and never see the budget, notes, plan or route.' : `Everyone here adds moments to ${trip.owner_name || 'the owner'}\u2019s trip.`}
    >
      {failed ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
          <Text style={{ flex: 1, color: colors.muted }}>
            {people ? 'This list may be out of date: there is no connection.' : 'Could not load who is in this trip. Check your connection.'}
          </Text>
          <Button compact onPress={() => void load()}>Try again</Button>
        </View>
      ) : null}
      {people ? people.map(row) : failed ? null : <ActivityIndicator style={{ marginVertical: 16 }} />}

      {owner
        ? waiting.map(w => (
            <View key={w.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.outline, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="clock-outline" size={18} color={colors.muted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', fontSize: 15 }} numberOfLines={1}>{w.display_name || `@${w.username}`}</Text>
                <Text style={{ color: colors.muted, fontSize: 12.5 }}>{w.username ? `@${w.username} \u00b7 ` : ''}{daysAgo(w.invited_at)}</Text>
              </View>
              <Button
                compact
                onPress={() =>
                  cancelInvite(trip.id, w.user_id).then(load, e => toast(userMessage(e, 'Could not cancel the invite. Try again.')))
                }
              >
                Cancel
              </Button>
            </View>
          ))
        : null}

      {owner ? (
        <View style={{ marginTop: 10, padding: 12, borderRadius: 16, backgroundColor: colors.primaryContainer }}>
          <Text style={{ fontWeight: '700', color: colors.onPrimaryContainer, marginBottom: 6 }}>Invite by username</Text>
          <SheetTextInput
            mode="outlined"
            dense
            placeholder="@username"
            value={handle}
            onChangeText={setHandle}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={invite}
            returnKeyType="send"
            style={{ backgroundColor: colors.surface }}
            accessibilityLabel="Invite by username"
          />
          {preview === undefined ? <ActivityIndicator size="small" style={{ marginTop: 10, alignSelf: 'flex-start' }} /> : null}
          {preview && preview.status === 'ok' && preview.user_id ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
              <PersonBadge face={facesFor([...(people ?? []), { user_id: preview.user_id, username: preview.username, display_name: preview.display_name, role: 'partner' }])[preview.user_id]} size={32} />
              <Text style={{ flex: 1, fontWeight: '600', color: colors.onPrimaryContainer }} numberOfLines={1}>
                {preview.display_name || `@${preview.username}`} <Text style={{ fontWeight: '400', color: colors.muted }}>@{preview.username}</Text>
              </Text>
            </View>
          ) : null}
          {preview ? (
            <Text style={{ marginTop: 8, fontSize: 13, color: colors.onPrimaryContainer }}>
              {partnerStatusLine(preview.status, clean, preview.display_name)}
            </Text>
          ) : null}
          {preview?.status === 'ok' ? (
            <Button mode="contained" onPress={invite} loading={busy} disabled={busy} style={{ marginTop: 10 }}>
              Invite {preview.display_name?.split(' ')[0] || `@${preview.username}`}
            </Button>
          ) : null}
          {preview?.status === 'none' ? (
            <Button mode="outlined" icon="send-outline" onPress={sendWayfare} style={{ marginTop: 10 }}>
              Send them Wayfare
            </Button>
          ) : null}
        </View>
      ) : null}

      {owner && partners.length ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
            <Icon name="feather" size={24} color={colors.onSurfaceVariant} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', fontSize: 15 }}>Partners can add</Text>
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>Switch off to pause adding without removing anyone</Text>
            </View>
            <Switch
              value={!paused}
              onValueChange={on =>
                setPartnersPaused(trip.id, !on).then(
                  () => setPaused(!on),
                  e => toast(userMessage(e, 'Could not change it. Try again when you have signal.'))
                )
              }
            />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
            <Icon name="bell-outline" size={24} color={colors.onSurfaceVariant} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', fontSize: 15 }}>Show when partners add</Text>
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>The line above the moments on this trip</Text>
            </View>
            <Switch value={lineOn} onValueChange={on => setPartnerLineOn(trip.id, on).then(() => setLineOn(on))} />
          </View>
        </>
      ) : null}

      {!owner && trip.my_role === 'partner' ? (
        <Pressable onPress={leave} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, marginTop: 6 }}>
          <Icon name="exit-run" size={24} color={colors.error} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '600', fontSize: 15, color: colors.error }}>Leave trip</Text>
            <Text style={{ color: colors.muted, fontSize: 12.5 }}>You choose what happens to your moments</Text>
          </View>
        </Pressable>
      ) : null}
    </Sheet>
  );
}
