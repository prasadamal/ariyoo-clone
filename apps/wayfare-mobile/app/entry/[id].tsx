import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { ActivityIndicator, Button, HelperText, IconButton, Text } from 'react-native-paper';
import { TextInput } from '../../src/ui/TextInput';
import { MoodChips } from '../../src/components/MoodChips';
import { useSafeAction, useToast } from '../../src/context/ToastContext';
import { goBackOrJourney } from '../../src/lib/goBack';
import { deleteEntry, deleteExpense, getEntry, getTrip, listEntryMedia, listExpenses, upsertEntry, upsertExpense, type LocalEntry, type LocalExpense, type LocalTrip } from '../../src/lib/localDb';
import { datesAfterMoment } from '../../src/lib/tripDates';
import { MoneySheet, type MomentMoney } from '../../src/features/trip/MoneySheet';
import { moneyIcon } from '../../src/features/trip/MomentComposer';
import { categoryLabel } from '../../src/lib/expenseCategories';
import { currencySymbol } from '../../src/lib/currencyMath';
import { formatMoney } from '../../src/lib/momentMoney';
import { SETTLEMENT } from '../../src/lib/split';
import { isPartnerTrip } from '../../src/lib/crewRules';
import { uuid } from '../../src/lib/id';
import { useAppTheme } from '../../src/theme';
import { Screen } from '../../src/ui/Screen';
import { Sheet } from '../../src/ui/Sheet';
import { Icon } from '../../src/ui/Icon';
import { WhenPicker } from '../../src/ui/WhenPicker';
import { useDiscardGuard } from '../../src/ui/useDiscardGuard';
import { userMessage } from '../../src/lib/userMessage';
import { toDayString } from '../../src/lib/format';
import { clockOf, momentAt, whenLabel, whenProblem } from '../../src/lib/whenRules';
import { MAX_MOMENT_TEXT } from '../../src/features/trip/MomentComposer';

/** True when the money on the moment differs from the expense saved for it. */
function moneyChanged(saved: LocalExpense | null, money: MomentMoney | null): boolean {
  if (!saved || !money) return Boolean(saved) !== Boolean(money);
  return saved.amount !== money.amount || saved.category !== money.category;
}

export default function EditEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const toast = useToast();
  const tryTo = useSafeAction();
  const [entry, setEntry] = useState<LocalEntry | null | undefined>(undefined);
  const [trip, setTrip] = useState<LocalTrip | null>(null);
  // Photos or voice notes keep a moment worth having even with no words.
  const [hasMedia, setHasMedia] = useState(false);
  const [body, setBody] = useState('');
  const [place, setPlace] = useState('');
  const [mood, setMood] = useState('');
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  // "When did it happen?": the day and time being chosen in the sheet.
  const [whenOpen, setWhenOpen] = useState(false);
  const [whenDay, setWhenDay] = useState('');
  const [whenTime, setWhenTime] = useState('');
  const [whenError, setWhenError] = useState<string | null>(null);
  // Money spent at this moment: the expense tied to it (if any) and what it will be after Save.
  const [linked, setLinked] = useState<LocalExpense | null>(null);
  const [money, setMoney] = useState<MomentMoney | null>(null);
  const [moneyOpen, setMoneyOpen] = useState(false);

  useEffect(() => {
    getEntry(String(id)).then(async e => {
      setEntry(e);
      if (e) {
        setBody(e.body ?? '');
        setPlace(e.place_name ?? '');
        setMood(e.mood ?? '');
        setWhen(e.recorded_at);
        const [t, media, spent] = await Promise.all([getTrip(e.trip_id).catch(() => null), listEntryMedia(e.id).catch(() => []), listExpenses(e.trip_id).catch(() => [] as LocalExpense[])]);
        setTrip(t);
        setHasMedia(media.length > 0);
        const mine = spent.find(x => x.entry_id === e.id && x.category !== SETTLEMENT) ?? null;
        setLinked(mine);
        setMoney(mine ? { amount: mine.amount, category: mine.category } : null);
      }
    });
  }, [id]);

  const dirty = !!entry && (body !== (entry.body ?? '') || place !== (entry.place_name ?? '') || mood !== (entry.mood ?? '') || when !== entry.recorded_at || moneyChanged(linked, money));
  const leave = useDiscardGuard(dirty && !busy);

  if (entry === undefined) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!entry) return <Text style={{ padding: 16 }}>This moment was deleted.</Text>;

  // Money already on the moment keeps the currency it was spent in (the journey's may have changed since).
  const symbol = currencySymbol(linked?.currency || trip?.currency || 'INR');
  // A moment with no words, photos or voice notes would show as an empty card.
  const empty = !body.trim() && !hasMedia && !money;

  const save = async () => {
    if (empty) {
      setTried(true);
      return;
    }
    setBusy(true);
    try {
      await upsertEntry({
        ...entry,
        recorded_at: when,
        body: body.trim() || null,
        place_name: place.trim() || null,
        mood: mood || null,
        sync_status: 'pending',
        updated_at: new Date().toISOString(),
      });
      // Money spent at this moment moves with it to its new day (Budget groups by day).
      const newDay = toDayString(new Date(when));
      if (newDay !== toDayString(new Date(entry.recorded_at))) {
        const now = new Date().toISOString();
        for (const x of (await listExpenses(entry.trip_id)).filter(x => x.entry_id === entry.id)) {
          await upsertExpense({ ...x, spent_on: newDay, sync_status: 'pending', updated_at: now });
        }
      }
      // Money added, changed or removed here.
      const now = new Date().toISOString();
      if (moneyChanged(linked, money)) {
        if (money && linked) {
          // A moment moved to another day takes its money along; otherwise the expense keeps its own day.
          const day = newDay !== toDayString(new Date(entry.recorded_at)) ? newDay : linked.spent_on;
          await upsertExpense({ ...linked, amount: money.amount, category: money.category, spent_on: day, sync_status: 'pending', updated_at: now });
        } else if (money) {
          await upsertExpense({
            id: uuid(),
            trip_id: entry.trip_id,
            category: money.category,
            amount: money.amount,
            currency: trip?.currency || 'INR',
            note: null,
            spent_on: newDay,
            paid_by: null,
            split_with: '[]',
            entry_id: entry.id,
            sync_status: 'pending',
            updated_at: now,
          });
        } else if (linked) {
          await deleteExpense(linked.id);
        }
      }
      const news = when !== entry.recorded_at ? await datesAfterMoment(entry.trip_id, entry.id, when) : null;
      leave(() => goBackOrJourney(entry.trip_id));
      if (news) toast(news.said, { label: news.label, onPress: () => void news.act().catch(() => toast('Could not change the dates. Try again.')) });
    } catch (e) {
      toast(userMessage(e, 'Could not save'));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert('Delete this moment?', 'Photos and voice notes in it are deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          tryTo(async () => {
            await deleteEntry(entry.id);
            await datesAfterMoment(entry.trip_id, entry.id, null);
            leave(() => goBackOrJourney(entry.trip_id));
          }, undefined, 'Could not delete the moment. Try again.'),
      },
    ]);

  const openWhen = () => {
    setWhenDay(toDayString(new Date(when)));
    setWhenTime(clockOf(when));
    setWhenError(null);
    setWhenOpen(true);
  };
  const applyWhen = () => {
    const iso = momentAt(whenDay, whenTime);
    const problem = whenProblem(iso);
    if (problem || !iso) return setWhenError(problem);
    setWhen(iso);
    setWhenOpen(false);
  };

  return (
    <Screen>
      {/* When it happened: tap to move it to another day or time (written up after the trip). */}
      <Pressable
        onPress={openWhen}
        accessibilityRole="button"
        accessibilityLabel={`When: ${whenLabel(when)}. Tap to change`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, marginBottom: 12, backgroundColor: pressed ? colors.primaryContainer : colors.surfaceVariant })}
      >
        <Icon name="calendar-clock" size={18} color={colors.primary} />
        <Text style={{ fontWeight: '700' }}>{whenLabel(when)}</Text>
        <Text style={{ color: colors.primary, fontWeight: '700' }}>Change</Text>
      </Pressable>
      <View style={{ gap: 12 }}>
        <TextInput mode="outlined" label="What happened?" value={body} onChangeText={setBody} multiline maxLength={MAX_MOMENT_TEXT} style={{ minHeight: 140 }} error={tried && empty} />
        {tried && empty ? <HelperText type="error" visible style={{ marginTop: -8 }}>Write something, or delete the moment below.</HelperText> : null}
        <TextInput mode="outlined" label="Place" value={place} onChangeText={setPlace} maxLength={120} left={<TextInput.Icon icon="map-marker-outline" />} />
        {/* Money spent at this moment: added to the journey's budget (its owner's, so not for a Trip Partner). */}
        {money ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => setMoneyOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Money spent: ${formatMoney(money.amount, symbol)}, ${categoryLabel(money.category)}. Tap to change`}
              style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: pressed ? colors.primaryContainer : colors.surfaceVariant })}
            >
              <Icon name={moneyIcon(symbol)} size={18} color={colors.primary} />
              <Text style={{ flex: 1, fontWeight: '700' }} numberOfLines={1}>
                {formatMoney(money.amount, symbol)} · {categoryLabel(money.category)}
              </Text>
              <Text style={{ color: colors.primary, fontWeight: '700' }}>Change</Text>
            </Pressable>
            <IconButton icon="close" size={20} onPress={() => setMoney(null)} accessibilityLabel="Remove money spent" />
          </View>
        ) : trip && isPartnerTrip(trip) ? null : (
          <Button mode="outlined" icon={moneyIcon(symbol)} onPress={() => setMoneyOpen(true)} style={{ alignSelf: 'flex-start' }}>
            Add money spent
          </Button>
        )}
        <MoodChips value={mood} onChange={setMood} />
        <Button mode="contained" onPress={save} loading={busy} disabled={busy}>
          Save
        </Button>
        <Button textColor={colors.error} icon="delete-outline" onPress={remove}>
          Delete moment
        </Button>
      </View>
      <MoneySheet visible={moneyOpen} onDismiss={() => setMoneyOpen(false)} currencySymbol={symbol} initial={money} onDone={setMoney} doneLabel={money ? 'Change' : 'Add to moment'} />
      <Sheet visible={whenOpen} onDismiss={() => setWhenOpen(false)} title="When did it happen?">
        <WhenPicker
          startsOn={trip?.starts_on}
          endsOn={trip?.ends_on}
          day={whenDay}
          onDay={d => {
            setWhenDay(d);
            setWhenError(null);
          }}
          time={whenTime}
          onTime={t => {
            setWhenTime(t);
            setWhenError(null);
          }}
          timeError={whenError}
        />
        <Button mode="contained" onPress={applyWhen} style={{ marginTop: 16 }} contentStyle={{ minHeight: 44 }}>
          Set time
        </Button>
      </Sheet>
    </Screen>
  );
}
