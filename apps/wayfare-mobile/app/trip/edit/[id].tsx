import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { useAuth } from '../../../src/context/AuthContext';
import { useSync } from '../../../src/context/SyncContext';
import { useToast } from '../../../src/context/ToastContext';
import { TripForm, emptyTripForm, type TripFormValues } from '../../../src/features/trip/TripForm';
import { goBackOrJourney } from '../../../src/lib/goBack';
import { getTrip, listExpenses, updateTrip } from '../../../src/lib/localDb';
import { datesByHand } from '../../../src/lib/tripDates';
import { galleryPhotoName, parseCoverLayout } from '../../../src/lib/coverLayout';
import { getRates, ratesNow } from '../../../src/lib/currency';
import { msSince } from '../../../src/lib/phoneClock';
import { within } from '../../../src/lib/timeLimit';
import { convert, formatMoney } from '../../../src/lib/currencyMath';
import { matchDestination, placeKeyFor } from '../../../src/lib/places';
import { pushTripNow } from '../../../src/lib/sync';
import { ownCoverPictures, saveCoverPoints, saveGalleryCover, type CoverPictures } from '../../../src/lib/tripCover';
import { Screen } from '../../../src/ui/Screen';
import { userMessage } from '../../../src/lib/userMessage';
import { JourneyGone } from '../../../src/ui/JourneyGone';
import { useDiscardGuard } from '../../../src/ui/useDiscardGuard';
import { DEVICE } from '../../../src/lib/device';

export default function EditTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = String(id);
  const { user } = useAuth();
  const { cloudOn } = useSync();
  const toast = useToast();
  // undefined while loading; null when the journey isn't on this phone (deleted, or left).
  const [initial, setInitial] = useState<TripFormValues | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  // The currency and budget as saved, to notice a currency change (the budget number would silently change meaning).
  const [saved, setSaved] = useState<{ currency: string; budget: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leave = useDiscardGuard(dirty && !busy);

  /** The cover as it is saved now; its own photos are looked up. */
  const [cover, setCover] = useState<{ key: string; own: CoverPictures | null } | null>(null);
  const coverSeen = useRef<string | null>(null);
  const load = useCallback(async () => {
    const t = await getTrip(tripId);
    if (!t) return setInitial(null);
    const key = `${t.cover_uri ?? ''} ${t.cover_layout ?? ''}`;
    if (coverSeen.current === key) return;
    coverSeen.current = key;
    const own = await ownCoverPictures(t);
    const covers = { coverUri: t.cover_uri ?? null, coverPoint: (t.cover_uri && parseCoverLayout(t.cover_layout).focus?.[galleryPhotoName(t.cover_uri)]) || null, ownPoints: null };
    setCover({ key, own });
    setSaved(now => now ?? { currency: t.currency || 'INR', budget: t.budget_total ?? null });
    // Back from the page where the cover is chosen: only the cover is new, what was typed here stays.
    setInitial(now =>
      now
        ? { ...now, ...covers }
        : emptyTripForm({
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
          ...covers,
        })
    );
  }, [tripId]);
  useFocusEffect(
    useCallback(() => {
      load().catch(() => setLoadFailed(true));
    }, [load])
  );

  /**
   * Changing the currency after a budget or expenses exist: say what happens and offer to convert the
   * budget at today's rate. Resolves to the budget to save, or undefined when the person cancels.
   */
  const confirmCurrencyChange = async (v: TripFormValues): Promise<number | null | undefined> => {
    const budget = v.budget ? Number(v.budget) : null;
    if (!saved || saved.currency === v.currency) return budget;
    const expenses = await listExpenses(tripId).catch(() => []);
    const hasExpenses = expenses.length > 0;
    const budgetUnchanged = budget != null && budget === saved.budget;
    if (!budgetUnchanged && !hasExpenses) return budget;
    const expenseLine = hasExpenses ? ` Expenses you already added stay in ${saved.currency} and are converted when totals are shown.` : '';
    // Newer rates if they come soon, else the kept ones: Save doesn't stand still on a weak signal.
    const rates = budgetUnchanged ? ((await within(getRates(), 3_000).catch(() => null)) ?? (await ratesNow())) : null;
    const converted = budgetUnchanged && rates ? convert(budget, saved.currency, v.currency, rates.rates) : null;
    return new Promise(resolve => {
      const cancel = { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve(undefined) };
      if (budgetUnchanged && converted != null) {
        const rounded = Math.round(converted);
        Alert.alert(
          `Change currency to ${v.currency}?`,
          `Your budget is ${formatMoney(budget, saved.currency)}. ${msSince(new Date(rates!.fetchedAt).getTime()) > 86_400_000 ? 'At the last known rate' : "At today's rate"} that's about ${formatMoney(rounded, v.currency)}.${expenseLine}`,
          [cancel, { text: 'Keep the number', onPress: () => resolve(budget) }, { text: 'Convert budget', onPress: () => resolve(rounded) }],
          { cancelable: true, onDismiss: () => resolve(undefined) }
        );
      } else {
        const budgetLine = budgetUnchanged ? ` Your budget stays ${budget} but in ${v.currency}; exchange rates aren't on this ${DEVICE} yet to convert it.` : '';
        Alert.alert(`Change currency to ${v.currency}?`, `${budgetLine}${expenseLine}`.trim(), [cancel, { text: 'Change', onPress: () => resolve(budget) }], {
          cancelable: true,
          onDismiss: () => resolve(undefined),
        });
      }
    });
  };

  const save = async (v: TripFormValues) => {
    const budgetTotal = await confirmCurrencyChange(v);
    if (budgetTotal === undefined) return;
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
        budget_total: budgetTotal,
        dest_lat: d?.lat ?? null,
        dest_lng: d?.lng ?? null,
      });
      // Dates changed here are yours now and stay. Taken away, they follow what is in the journey.
      const news = v.startsOn !== initial?.startsOn || v.endsOn !== initial?.endsOn ? await datesByHand(tripId, { starts_on: v.startsOn, ends_on: v.endsOn }) : null;
      // Only when you changed or moved it: a cover made of the journey's own photos stays as it is.
      if (v.coverUri !== initial?.coverUri || v.coverPoint !== initial?.coverPoint) await saveGalleryCover(tripId, v.coverUri, v.coverPoint);
      if (!v.coverUri && v.ownPoints) await saveCoverPoints(tripId, v.ownPoints);
      // Straight to the cloud only when backup is on; otherwise the change stays on this phone. It
      // is saved here already, so nobody waits for the connection.
      if (user && cloudOn) void pushTripNow(user.id, tripId).catch(() => undefined);
      leave(() => goBackOrJourney(tripId));
      if (news) toast(news.said, { label: news.label, onPress: () => void news.act().catch(() => toast('Could not change the dates. Try again.')) });
    } catch (e) {
      toast(userMessage(e, 'Could not save'));
    } finally {
      setBusy(false);
    }
  };

  if (loadFailed) return <JourneyGone failed />;
  if (initial === undefined) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!initial) return <JourneyGone />;
  return (
    <Screen>
      <TripForm initial={initial} submitLabel="Save changes" busy={busy} onSubmit={save} coverSeed={id} onDirty={setDirty} cover={cover ? { ...cover, onChoose: () => router.push({ pathname: '/trip/cover/[id]', params: { id: tripId } }) } : undefined} />
    </Screen>
  );
}
