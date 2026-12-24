import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Share, View } from 'react-native';
import { ActivityIndicator, Button, Switch, Text } from 'react-native-paper';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { cleanHandle, findTraveller, validHandle, type Traveller } from '../../lib/crew';
import type { LocalTrip } from '../../lib/localDb';
import { pushTripNow } from '../../lib/sync';
import {
  addFriendByUsername,
  answerRequest,
  friendLinkUrl,
  friendName,
  friendsError,
  loadTripFriends,
  removeFriend,
  setFriendsCanAsk,
  type TripFriend,
  type TripFriendsState,
} from '../../lib/tripFriends';
import { useAppTheme } from '../../theme';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { Sheet, SheetTextInput } from '../../ui/Sheet';

type Props = { trip: LocalTrip; visible: boolean; onDismiss: () => void; onChanged?: (s: TripFriendsState) => void };

/**
 * "Who can add": the owner's switch for the quiet line on the trip link page, waiting requests
 * (Allow / Not now), the friends who can add (Send link, remove) and adding someone by username.
 */
export function TripFriendsSheet({ trip, visible, onDismiss, onChanged }: Props) {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const toast = useToast();
  const [state, setState] = useState<TripFriendsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [handle, setHandle] = useState('');
  const [found, setFound] = useState<Traveller | null | undefined>(undefined);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    try {
      const s = await loadTripFriends(trip.id);
      setState(s);
      setError(null);
      onChanged?.(s);
    } catch (e) {
      setError(friendsError(e));
    }
  }, [trip.id, onChanged]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const clean = cleanHandle(handle);
  useEffect(() => {
    if (!validHandle(clean)) return setFound(undefined);
    let alive = true;
    const t = setTimeout(() => findTraveller(clean).then(r => alive && setFound(r)).catch(() => alive && setFound(undefined)), 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [clean]);

  /** One change at a time, so a double tap can't send it twice. */
  const run = async (key: string, fn: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(key);
    try {
      await fn();
      await load();
    } catch (e) {
      toast(friendsError(e));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  const toggle = (on: boolean) =>
    run('switch', async () => {
      if (user) await pushTripNow(user.id, trip.id);
      await setFriendsCanAsk(trip.id, on);
      toast(on ? 'A small line is now at the end of the trip page' : 'The line is gone. Friends you allowed can still add.');
    });

  const answer = (p: TripFriend, allow: boolean) =>
    run(p.user_id, async () => {
      const r = await answerRequest(trip.id, p.user_id, allow);
      if (r === 'allowed') toast(`${friendName(p)} can add moments now`);
      else if (r === 'declined') toast(`${friendName(p)} can't ask again`);
    });

  const remove = (p: TripFriend) =>
    Alert.alert(`Stop ${friendName(p)} adding?`, 'What they added stays in the journey. You can delete any moment. They can’t ask again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop', style: 'destructive', onPress: () => run(p.user_id, () => removeFriend(trip.id, p.user_id)) },
    ]);

  const sendLink = async (p: TripFriend) => {
    if (!trip.share_id) return;
    await Share.share({ message: `Add your moments to “${trip.title}” on Wayfare: ${friendLinkUrl(trip.share_id)}` }).catch(() => undefined);
    void p;
  };

  const addByName = () =>
    run('add', async () => {
      await addFriendByUsername(trip.id, clean);
      toast(`${found ? friendName(found) : '@' + clean} can add moments now`);
      setHandle('');
      setFound(undefined);
      setAdding(false);
    });

  const row = (p: TripFriend, right: React.ReactNode, sub: string) => (
    <View key={p.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <Avatar id={p.user_id} name={friendName(p)} path={p.avatar_path} size={40} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600', fontSize: 15 }} numberOfLines={1}>{friendName(p)}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>{sub}</Text>
      </View>
      {right}
    </View>
  );

  return (
    <Sheet visible={visible} onDismiss={onDismiss} title="Who can add" subtitle="Everyone with the trip link can read it. People here can also add their moments.">
      {!state && !error ? <ActivityIndicator style={{ marginVertical: 24 }} /> : null}
      {error ? <Text style={{ color: colors.danger, marginVertical: 12 }}>{error}</Text> : null}
      {state ? (
        <View>
          <Pressable
            onPress={() => toggle(!state.can_ask)}
            disabled={busy !== null}
            accessibilityRole="switch"
            accessibilityState={{ checked: state.can_ask }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }}
          >
            <Icon name="account-multiple-plus-outline" size={24} color={colors.onSurfaceVariant} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', fontSize: 15 }}>Trip friends can add</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {state.can_ask ? 'A small line at the end of the trip page lets them ask you' : 'Off: the trip page looks as it always did'}
              </Text>
            </View>
            <Switch value={state.can_ask} onValueChange={toggle} disabled={busy !== null} accessibilityLabel="Trip friends can add" />
          </Pressable>

          {state.requests.length ? (
            <View style={{ marginTop: 8 }}>
              <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13, marginBottom: 2 }}>Asked to add</Text>
              {state.requests.map(p =>
                row(
                  p,
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    <Button mode="contained" compact onPress={() => answer(p, true)} loading={busy === p.user_id} disabled={busy !== null}>Allow</Button>
                    <Button compact onPress={() => answer(p, false)} disabled={busy !== null}>Not now</Button>
                  </View>,
                  p.username ? `@${p.username}` : 'Asked from the trip page',
                ),
              )}
            </View>
          ) : null}

          {state.editors.length ? (
            <View style={{ marginTop: 8 }}>
              <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13, marginBottom: 2 }}>Can add</Text>
              {state.editors.map(p =>
                row(
                  p,
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Button compact onPress={() => sendLink(p)} disabled={!trip.share_id}>Send link</Button>
                    <Pressable onPress={() => remove(p)} accessibilityRole="button" accessibilityLabel={`Stop ${friendName(p)} adding`} hitSlop={8} style={{ padding: 6 }}>
                      <Icon name="close" size={20} color={colors.muted} />
                    </Pressable>
                  </View>,
                  `${p.username ? '@' + p.username + ' · ' : ''}can add moments`,
                ),
              )}
            </View>
          ) : null}

          {adding ? (
            <View style={{ marginTop: 10, gap: 8 }}>
              <SheetTextInput label="Their Wayfare username" value={handle} onChangeText={setHandle} autoCapitalize="none" autoCorrect={false} />
              {found ? row({ user_id: found.id, username: found.username, display_name: found.display_name, avatar_path: found.avatar_path }, <Icon name="check-circle" size={22} color={colors.primary} />, `@${found.username}`) : null}
              {found === null && validHandle(clean) ? <Text style={{ color: colors.muted, fontSize: 13 }}>No one has that username. They get one when they sign in on the trip page.</Text> : null}
              <Button mode="contained" onPress={addByName} disabled={!found || busy !== null} loading={busy === 'add'}>Let them add</Button>
            </View>
          ) : (
            <Button icon="at" onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start', marginTop: 6 }}>Add by username instead</Button>
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
