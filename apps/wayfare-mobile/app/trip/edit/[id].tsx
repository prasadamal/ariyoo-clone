import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useAuth } from '../../../src/context/AuthContext';
import { useSync } from '../../../src/context/SyncContext';
import { useToast } from '../../../src/context/ToastContext';
import { TripForm, emptyTripForm, type TripFormValues } from '../../../src/features/trip/TripForm';
import { getTrip, setTripCover, updateTrip } from '../../../src/lib/localDb';
import { matchDestination, placeKeyFor } from '../../../src/lib/places';
import { pushTripNow } from '../../../src/lib/sync';
import { Screen } from '../../../src/ui/Screen';
import { userMessage } from '../../../src/lib/userMessage';
import { Text } from 'react-native-paper';
import { useDiscardGuard } from '../../../src/ui/useDiscardGuard';

export default function EditTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = String(id);
  const { user } = useAuth();
  const { cloudOn } = useSync();
  const toast = useToast();
  // undefined while loading; null when the journey isn't on this phone (deleted, or left).
  const [initial, setInitial] = useState<TripFormValues | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leave = useDiscardGuard(dirty && !busy);

  useEffect(() => {
    getTrip(tripId).then(t => {
      if (!t) return setInitial(null);
      setInitial(
        emptyTripForm({
          title: t.title,
          destination: t.destination ?? '',
          destinationMatch: matchDestination(t.destination ?? '') ?? undefined,
          tripType: t.trip_type,
          startsOn: t.starts_on,
          endsOn: t.ends_on,
          companions: t.companions ?? '',
          currency: t.currency || 'INR',
          budget: t.budget_total ? String(t.budget_total) : '',
          notes: t.notes ?? '',
          openToMeet: t.open_to_meet === 1,
          coverUri: t.cover_uri ?? null,
        })
      );
    });
  }, [tripId]);

  const save = async (v: TripFormValues) => {
    setBusy(true);
    try {
      const d = v.destinationMatch;
      await updateTrip(tripId, {
        title: v.title.trim(),
        trip_type: v.tripType,
        destination: v.destination.trim() || null,
        starts_on: v.startsOn,
        ends_on: v.endsOn,
        companions: v.companions.trim() || null,
        notes: v.notes.trim() || null,
        place_key: d?.key ?? placeKeyFor(v.destination),
        open_to_meet: v.openToMeet && user ? 1 : 0,
        currency: v.currency,
        budget_total: v.budget ? Number(v.budget) : null,
        dest_lat: d?.lat ?? null,
        dest_lng: d?.lng ?? null,
      });
      await setTripCover(tripId, v.coverUri);
      // Straight to the cloud only when backup is on; otherwise the change stays on this phone.
      if (user && cloudOn) await pushTripNow(user.id, tripId).catch(() => undefined);
      leave(() => router.back());
    } catch (e) {
      toast(userMessage(e, 'Could not save'));
    } finally {
      setBusy(false);
    }
  };

  if (initial === undefined) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!initial) return <Text style={{ padding: 16 }}>This journey is no longer on this device.</Text>;
  return (
    <Screen>
      <TripForm initial={initial} submitLabel="Save changes" busy={busy} onSubmit={save} coverSeed={id} onDirty={setDirty} />
    </Screen>
  );
}
