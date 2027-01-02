import { router, useLocalSearchParams } from 'expo-router';
import { track } from '../../src/lib/telemetry';
import { useEffect, useMemo, useState } from 'react';
import { uuid } from '../../src/lib/id';
import { NEW_JOURNEY_SIGNUP, useAuth, useCanStartJourney } from '../../src/context/AuthContext';
import { useToast } from '../../src/context/ToastContext';
import { TripForm, emptyTripForm, type TripFormValues } from '../../src/features/trip/TripForm';
import { upsertTrip } from '../../src/lib/localDb';
import { datesByHand } from '../../src/lib/tripDates';
import { getPlace, placeKeyFor, placeText } from '../../src/lib/places';
import { pushTripNow } from '../../src/lib/sync';
import { saveGalleryCover } from '../../src/lib/tripCover';
import { Screen } from '../../src/ui/Screen';
import { userMessage } from '../../src/lib/userMessage';
import { useDiscardGuard } from '../../src/ui/useDiscardGuard';

export default function NewTripScreen() {
  const params = useLocalSearchParams<{ placeKey?: string; title?: string; tripType?: string; startsOn?: string; endsOn?: string }>();
  const { user, loading } = useAuth();
  const canStart = useCanStartJourney();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // Something typed or picked: closing asks "Discard changes?" first.
  const [dirty, setDirty] = useState(false);
  const leave = useDiscardGuard(dirty && !busy);
  // Journaling without an account: journeys need one, so sign-up comes first (from any link here).
  useEffect(() => {
    // Wait until sign-in has been checked: a signed-in person opening this link isn't a guest.
    if (!loading && !canStart) router.replace(NEW_JOURNEY_SIGNUP as never);
  }, [canStart, loading]);

  const initial = useMemo(() => {
    const d = getPlace(params.placeKey ? String(params.placeKey) : null);
    return emptyTripForm({
      title: params.title ? String(params.title) : d?.name ?? '',
      destination: d ? placeText(d) : '',
      destinationMatch: d,
      tripType: params.tripType ? String(params.tripType) : d?.kinds.includes('trek') ? 'trek' : d?.kinds.includes('beach') ? 'beach' : 'trek',
      currency: d?.currency ?? 'INR',
      startsOn: params.startsOn ? String(params.startsOn) : null,
      endsOn: params.endsOn ? String(params.endsOn) : null,
    });
  }, [params.placeKey, params.title, params.tripType, params.startsOn, params.endsOn]);

  // Made up front so the cover shown while you fill this in is the one the journey keeps.
  const [newId] = useState(uuid);
  const create = async (v: TripFormValues) => {
    setBusy(true);
    try {
      const id = newId;
      const d = v.destinationMatch;
      await upsertTrip({
        id,
        title: v.title.trim(),
        trip_type: v.tripType,
        destination: v.destination.trim() || null,
        starts_on: v.startsOn,
        ends_on: v.endsOn,
        visibility: 'private',
        companions: v.companions.trim() || null,
        status: 'active',
        notes: v.notes.trim() || null,
        share_id: null,
        place_key: d?.key ?? placeKeyFor(v.destination),
        open_to_meet: v.openToMeet && user ? 1 : 0,
        currency: v.currency,
        budget_total: v.budget ? Number(v.budget) : null,
        dest_lat: d?.lat ?? null,
        dest_lng: d?.lng ?? null,
        sync_status: 'pending',
        updated_at: new Date().toISOString(),
      });
      if (v.startsOn || v.endsOn) await datesByHand(id, { starts_on: v.startsOn, ends_on: v.endsOn });
      if (v.coverUri) await saveGalleryCover(id, v.coverUri, v.coverPoint);
      // Packing comes from your personal lists (short / long / custom) in the Pack tab.
      if (v.openToMeet && user) {
        // Upload now so matching (and match notifications) work immediately.
        await pushTripNow(user.id, id).catch(() => toast('Saved offline — matching starts once you are online.'));
      }
      void track('trip_created');
      leave(() => router.replace(`/trip/${id}`));
    } catch (e) {
      toast(userMessage(e, 'Could not create journey'));
    } finally {
      setBusy(false);
    }
  };

  if (!canStart) return null;
  return (
    <Screen padded={false} bottomSpace={32}>
      <TripForm
        layout="cover"
        initial={initial}
        submitLabel="Create journey"
        coverSeed={newId}
        busy={busy}
        onSubmit={create}
        onDirty={setDirty}
        onClose={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
      />
    </Screen>
  );
}
