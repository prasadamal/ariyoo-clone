import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { ActivityIndicator, Button, HelperText, Text } from 'react-native-paper';
import { TextInput } from '../../src/ui/TextInput';
import { MoodChips } from '../../src/components/MoodChips';
import { useToast } from '../../src/context/ToastContext';
import { deleteEntry, getEntry, getTrip, listEntryMedia, listExpenses, upsertEntry, upsertExpense, type LocalEntry, type LocalTrip } from '../../src/lib/localDb';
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

export default function EditEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const toast = useToast();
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

  useEffect(() => {
    getEntry(String(id)).then(async e => {
      setEntry(e);
      if (e) {
        setBody(e.body ?? '');
        setPlace(e.place_name ?? '');
        setMood(e.mood ?? '');
        setWhen(e.recorded_at);
        const [t, media] = await Promise.all([getTrip(e.trip_id).catch(() => null), listEntryMedia(e.id).catch(() => [])]);
        setTrip(t);
        setHasMedia(media.length > 0);
      }
    });
  }, [id]);

  const dirty = !!entry && (body !== (entry.body ?? '') || place !== (entry.place_name ?? '') || mood !== (entry.mood ?? '') || when !== entry.recorded_at);
  const leave = useDiscardGuard(dirty && !busy);

  if (entry === undefined) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!entry) return <Text style={{ padding: 16 }}>This moment was deleted.</Text>;

  // A moment with no words, photos or voice notes would show as an empty card.
  const empty = !body.trim() && !hasMedia;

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
      leave(() => router.back());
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
        onPress: async () => {
          await deleteEntry(entry.id);
          leave(() => router.back());
        },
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
        <MoodChips value={mood} onChange={setMood} />
        <Button mode="contained" onPress={save} loading={busy} disabled={busy}>
          Save
        </Button>
        <Button textColor={colors.error} icon="delete-outline" onPress={remove}>
          Delete moment
        </Button>
      </View>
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
        <Button mode="contained" onPress={applyWhen} style={{ marginTop: 16 }} contentStyle={{ height: 44 }}>
          Set time
        </Button>
      </Sheet>
    </Screen>
  );
}
