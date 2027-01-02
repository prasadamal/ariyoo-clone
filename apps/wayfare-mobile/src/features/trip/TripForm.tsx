import { amountProblem } from '../../lib/momentMoney';
import { typedAmount } from '../../lib/amountInput';
import { capitalizeWords } from '../../lib/names';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, TextInput as RNTextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, HelperText, Switch, Text } from 'react-native-paper';
import { TextInput } from '../../ui/TextInput';
import { TRIP_TYPES, typeForDestination } from '../../content/tripTypes';
import { useCanConnect } from '../../context/AuthContext';
import { currencyChoices } from '../../lib/currencyMath';
import { readPlace, type Place } from '../../lib/places';
import { useAppTheme } from '../../theme';
import { ChipSelect } from '../../ui/ChipSelect';
import { DateRangeField } from '../../ui/DateRangeField';
import { COVER_HEIGHT, CoverPicker } from './CoverPicker';
import { pickPhotos } from './photoPicker';
import { PHOTO_POINT, type CoverPoint } from '../../lib/coverLayout';
import { usePageDimensions } from '../../lib/pageWidth';
import { PhotoCrop } from '../../ui/PhotoCrop';
import { persistCoverPhoto } from '../../lib/media';
import { useToast } from '../../context/ToastContext';
import { TripCover } from '../../ui/TripCover';
import { coverArtFor } from '../../ui/coverArt';
import { Icon } from '../../ui/Icon';
import { PlaceField } from '../../ui/PlaceField';
import { CREW_ENABLED, SOCIAL_ENABLED } from '../../lib/features';
import { userMessage } from '../../lib/userMessage';

export type TripFormValues = {
  title: string;
  destination: string;
  destinationMatch: Place | undefined;
  tripType: string;
  startsOn: string | null;
  endsOn: string | null;
  companions: string;
  currency: string;
  budget: string;
  notes: string;
  openToMeet: boolean;
  /** Cover photo kept on this phone (a stored file), or null. */
  coverUri: string | null;
  /** Where that photo sits in its frame, once you moved it. */
  coverPoint: CoverPoint | null;
  /** The journey's own photos on the cover, moved or cropped here: where each sits, by photo id. */
  ownPoints: Record<string, CoverPoint> | null;
};

export function emptyTripForm(partial: Partial<TripFormValues> = {}): TripFormValues {
  return {
    title: '',
    destination: '',
    destinationMatch: undefined,
    tripType: 'trek',
    startsOn: null,
    endsOn: null,
    companions: '',
    currency: 'INR',
    budget: '',
    notes: '',
    openToMeet: false,
    coverUri: null,
    coverPoint: null,
    ownPoints: null,
    ...partial,
  };
}

type Props = {
  initial: TripFormValues;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (values: TripFormValues) => void;
  /**
   * "cover": the cover photo on top with the title typed onto it, the essentials below and the rest
   * (companions, currency, budget) behind "More" (the founder's pick for New journey). "classic": one form.
   */
  layout?: 'classic' | 'cover';
  /** The × on the cover (layout "cover"). */
  onClose?: () => void;
  /** The journey's id: picks the same default cover the journey will show. */
  coverSeed?: string;
  /**
   * Editing a journey: the photos of its own that its cover shows, and the page to choose others (`onChoose`). `key` changes
   * when the saved cover did, on that page: the form then takes it over from `initial` and keeps everything else as typed.
   */
  cover?: { key: string; own: { ids: string[]; uris: string[]; points: CoverPoint[] } | null; onChoose: () => void };
  /** Told whether anything differs from `initial` (for "Discard changes?"). */
  onDirty?: (dirty: boolean) => void;
};

const CUSTOM = '__custom__';

/** The form's values as they are saved, to tell whether anything was changed. */
const formKey = (v: TripFormValues) => JSON.stringify({ ...v, destinationMatch: v.destinationMatch?.key ?? null });

export function TripForm({ initial, submitLabel, busy, onSubmit, layout = 'classic', onClose, coverSeed, onDirty, cover }: Props) {
  const { colors } = useAppTheme();
  const canConnect = useCanConnect();
  const [v, setV] = useState<TripFormValues>(initial);
  const [titleTouched, setTitleTouched] = useState(!!initial.title);
  // Picked a type yourself (or editing a journey): the destination no longer changes it.
  const [typeTouched, setTypeTouched] = useState(!!initial.title);
  const [more, setMore] = useState(false);
  // Picked a currency yourself: a destination picked after doesn't change it.
  const [currencyTouched, setCurrencyTouched] = useState(!!initial.title);
  useEffect(() => {
    onDirty?.(formKey(v) !== formKey(initial));
  }, [v, initial, onDirty]);
  // A type that isn't one of the built-in ones is your own ("Custom"): its name, or null.
  const [customType, setCustomType] = useState<string | null>(
    initial.tripType && !TRIP_TYPES.some(t => t.value === initial.tripType) ? (initial.tripType === 'custom' ? '' : initial.tripType) : null,
  );
  const set = (patch: Partial<TripFormValues>) => setV(prev => ({ ...prev, ...patch }));

  useEffect(() => {
    setV(initial);
    setTitleTouched(!!initial.title);
    setTypeTouched(!!initial.title);
    setCustomType(initial.tripType && !TRIP_TYPES.some(t => t.value === initial.tripType) ? (initial.tripType === 'custom' ? '' : initial.tripType) : null);
  }, [initial.title, initial.destination]);

  useEffect(() => {
    if (cover?.key != null) set({ coverUri: initial.coverUri, coverPoint: initial.coverPoint, ownPoints: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cover?.key]);

  const onDestination = (text: string, match: Place | undefined) => {
    const read = readPlace(text);
    const d = match ?? read?.place;
    // What the place suggests goes again when the text goes on to name another ("Pai", then "Pailin").
    const patch: Partial<TripFormValues> = { destination: text, destinationMatch: d };
    // "Rome, Florence, Venice" is a better name for it than the first of them.
    if (!titleTouched) patch.title = d ? (read?.whole ? d.name : text.trim()) : initial.title;
    // The destination's currency (Bali → IDR, then Goa → INR again), until you choose one yourself.
    if (!currencyTouched) patch.currency = d?.currency ?? initial.currency;
    // The destination suggests the type (Goa → Beach), until you pick one yourself.
    if (!typeTouched && customType == null) patch.tripType = (d && typeForDestination(d)) ?? initial.tripType;
    set(patch);
  };
  /** A type you chose yourself: kept, whatever destination you pick after. */
  const pickType = (patch: Partial<TripFormValues>) => {
    setTypeTouched(true);
    set(patch);
  };

  const datesInvalid = !!(v.startsOn && v.endsOn && v.endsOn < v.startsOn);
  // A Collection is no stay from one day to another: its dates don't follow (lib/tripDates.ts).
  const datesHint = v.tripType === 'collection' ? undefined : 'No dates yet? Leave them empty: they come from your photos and moments.';
  const budgetIssue = amountProblem(v.budget);
  const budgetInvalid = Boolean(budgetIssue);
  const titleMissing = v.title.trim().length === 0;
  // The button always answers a tap: if something is missing it says what, in red, instead of
  // sitting greyed out with no reason (a tester couldn't tell why "Create journey" did nothing).
  const problem = titleMissing ? 'Give your journey a name first (for example "Goa with friends").' : datesInvalid ? 'The end date is before the start date.' : budgetIssue ? `Budget: ${budgetIssue}` : null;
  const [tried, setTried] = useState(false);
  const showTitleError = tried && titleMissing;
  const submit = () => {
    if (problem) {
      setTried(true);
      return;
    }
    onSubmit(v);
  };

  const submitButton = (
    <>
      {tried && problem ? (
        <HelperText type="error" visible style={{ marginBottom: -4 }}>
          {problem}
        </HelperText>
      ) : null}
      <Button mode="contained" onPress={submit} loading={busy} disabled={busy} style={{ marginTop: 8 }}>
        {submitLabel}
      </Button>
    </>
  );

  if (layout === 'cover') {
    return (
      <View>
        <CoverHero
          uri={v.coverUri}
          coverSeed={coverSeed}
          tripType={v.tripType}
          title={v.title}
          onTitle={t => {
            setTitleTouched(true);
            set({ title: t });
          }}
          onCover={uri => set({ coverUri: uri, coverPoint: null })}
          point={v.coverPoint}
          onMove={point => set({ coverPoint: point })}
          onClose={onClose}
        />
        <View style={{ padding: 16, gap: 12 }}>
          {showTitleError ? <HelperText type="error" visible style={{ marginTop: -8 }}>Add a name for your journey above.</HelperText> : null}
          <PlaceField value={v.destination} onChange={onDestination} label="Going to" ideas />
          <DateRangeField split startsOn={v.startsOn} endsOn={v.endsOn} onChange={r => set(r)} hint={datesHint} />
          {datesInvalid ? <HelperText type="error">The end date is before the start date.</HelperText> : null}
          <Text style={{ fontWeight: '600', marginTop: 4 }}>Type of journey</Text>
          {/* The last chip is your own type of journey (Wedding, Work trip…). */}
          <ChipSelect
            options={[
              ...TRIP_TYPES,
              {
                value: CUSTOM,
                label: customType ? customType : 'Custom',
                icon: 'plus',
              },
            ]}
            value={customType != null ? CUSTOM : v.tripType}
            onChange={t => {
              if (t === CUSTOM) {
                setCustomType(customType ?? '');
                pickType({ tripType: (customType ?? '').trim() || 'custom' });
              } else {
                setCustomType(null);
                pickType({ tripType: t });
              }
            }}
          />
          {customType != null ? (
            <TextInput
              mode="outlined"
              label="Your type of journey"
              placeholder="e.g. Wedding, Work trip, Festival"
              value={customType}
              onChangeText={t => {
                const clean = capitalizeWords(t).slice(0, 24);
                setCustomType(clean);
                pickType({ tripType: clean.trim() || 'custom' });
              }}
              maxLength={24}
              autoFocus={!customType}
            />
          ) : null}
          <Pressable
            onPress={() => setMore(m => !m)}
            accessibilityRole="button"
            accessibilityState={{ expanded: more }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 6,
            }}
          >
            <Text style={{ color: colors.muted, flex: 1 }}>{more ? 'Less' : CREW_ENABLED ? 'More: companions, currency, budget' : 'More: currency, budget'}</Text>
            <Icon name={more ? 'chevron-up' : 'chevron-right'} size={20} color={colors.muted} />
          </Pressable>
          {more ? (
            <>
              {CREW_ENABLED ? (
                <>
                  <TextInput
                    mode="outlined"
                    label="Travelling with"
                    placeholder="Arif, Neha"
                    value={v.companions}
                    onChangeText={t => set({ companions: capitalizeWords(t) })}
                    maxLength={200}
                    left={<TextInput.Icon icon="account-multiple-outline" />}
                  />
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: -6 }}>Names, separated by commas. Used to split costs in Budget.</Text>
                </>
              ) : null}
              <Text style={{ fontWeight: '600', marginTop: 4 }}>Trip currency</Text>
              <ChipSelect
                scroll
                options={currencyChoices(v.destinationMatch?.currency, v.currency).map(c => ({
                  value: c,
                  label: c,
                }))}
                value={v.currency}
                onChange={c => {
                  setCurrencyTouched(true);
                  set({ currency: c });
                }}
              />
              <TextInput
                mode="outlined"
                label={`Expected budget (${v.currency}, optional)`}
                value={v.budget}
                onChangeText={t => set({ budget: typedAmount(t) })}
                keyboardType="decimal-pad"
                error={budgetInvalid}
                maxLength={14}
              />
              {budgetIssue ? <HelperText type="error">{budgetIssue}</HelperText> : null}
            </>
          ) : null}
          {SOCIAL_ENABLED ? (
            <>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  padding: 14,
                  borderRadius: 16,
                  backgroundColor: colors.secondaryContainer,
                  opacity: canConnect ? 1 : 0.6,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontWeight: '700',
                      color: colors.onSecondaryContainer,
                    }}
                  >
                    Open to meet travellers
                  </Text>
                  <Text
                    style={{
                      color: colors.onSecondaryContainer,
                      fontSize: 12,
                      marginTop: 2,
                      lineHeight: 17,
                    }}
                  >
                    {canConnect
                      ? 'Others heading to the same place around your dates can see your name and dates — never your journal or exact location.'
                      : 'Sign in to find travellers heading the same way.'}
                  </Text>
                </View>
                <Switch accessibilityLabel="Open to meet travellers" value={v.openToMeet && canConnect} onValueChange={o => set({ openToMeet: o })} disabled={!canConnect} />
              </View>
              {v.openToMeet && canConnect && (!v.startsOn || !v.destinationMatch) ? (
                <HelperText type="info">Tip: pick a listed destination and add dates so we can match you.</HelperText>
              ) : null}
            </>
          ) : null}

          {submitButton}
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <TextInput
        mode="outlined"
        label="Journey title"
        value={v.title}
        onChangeText={t => {
          setTitleTouched(true);
          set({ title: t });
        }}
        maxLength={120}
        error={showTitleError}
      />
      {showTitleError ? <HelperText type="error" visible style={{ marginTop: -10 }}>Add a name for your journey.</HelperText> : null}
      <PlaceField value={v.destination} onChange={onDestination} label="Going to" ideas />
      <CoverPicker
        value={v.coverUri}
        onChange={uri => set({ coverUri: uri, coverPoint: null })}
        point={v.coverPoint}
        onMove={point => set({ coverPoint: point })}
        own={cover?.own ? { uris: cover.own.uris, points: cover.own.ids.map((id, i) => v.ownPoints?.[id] ?? cover.own!.points[i]) } : null}
        onMoveOwn={points => set({ ownPoints: Object.fromEntries((cover?.own?.ids ?? []).map((id, i) => [id, points[i]])) })}
        onChooseOwn={cover?.onChoose}
        fallback={coverArtFor(v.tripType, coverSeed)}
      />
      <Text style={{ fontWeight: '600', marginTop: 4 }}>Type of journey</Text>
      {/* The last chip is your own type of journey (Wedding, Work trip…). */}
      <ChipSelect
        options={[
          ...TRIP_TYPES,
          {
            value: CUSTOM,
            label: customType ? customType : 'Custom',
            icon: 'plus',
          },
        ]}
        value={customType != null ? CUSTOM : v.tripType}
        onChange={t => {
          if (t === CUSTOM) {
            setCustomType(customType ?? '');
            pickType({ tripType: (customType ?? '').trim() || 'custom' });
          } else {
            setCustomType(null);
            pickType({ tripType: t });
          }
        }}
      />
      {customType != null ? (
        <TextInput
          mode="outlined"
          label="Your type of journey"
          placeholder="e.g. Wedding, Work trip, Festival"
          value={customType}
          onChangeText={t => {
            const clean = capitalizeWords(t).slice(0, 24);
            setCustomType(clean);
            pickType({ tripType: clean.trim() || 'custom' });
          }}
          maxLength={24}
          autoFocus={!customType}
        />
      ) : null}
      <DateRangeField startsOn={v.startsOn} endsOn={v.endsOn} onChange={r => set(r)} hint={datesHint} />
      {datesInvalid ? <HelperText type="error">The end date is before the start date.</HelperText> : null}
      {CREW_ENABLED ? (
        <>
          <TextInput
            mode="outlined"
            label="Travelling with"
            placeholder="Arif, Neha"
            value={v.companions}
            onChangeText={t => set({ companions: capitalizeWords(t) })}
            maxLength={200}
            left={<TextInput.Icon icon="account-multiple-outline" />}
          />
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: -6 }}>Names, separated by commas. Used to split costs in Budget.</Text>
        </>
      ) : null}
      <Text style={{ fontWeight: '600', marginTop: 4 }}>Trip currency</Text>
      <ChipSelect scroll options={currencyChoices(v.destinationMatch?.currency, v.currency).map(c => ({ value: c, label: c }))} value={v.currency} onChange={c => { setCurrencyTouched(true); set({ currency: c }); }} />
      <TextInput
        mode="outlined"
        label={`Expected budget (${v.currency}, optional)`}
        value={v.budget}
        onChangeText={t => set({ budget: typedAmount(t) })}
        keyboardType="decimal-pad"
        error={budgetInvalid}
        maxLength={14}
      />
      {budgetIssue ? <HelperText type="error">{budgetIssue}</HelperText> : null}

      {SOCIAL_ENABLED ? (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              borderRadius: 16,
              backgroundColor: colors.secondaryContainer,
              opacity: canConnect ? 1 : 0.6,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontWeight: '700',
                  color: colors.onSecondaryContainer,
                }}
              >
                Open to meet travellers
              </Text>
              <Text
                style={{
                  color: colors.onSecondaryContainer,
                  fontSize: 12,
                  marginTop: 2,
                  lineHeight: 17,
                }}
              >
                {canConnect
                  ? 'Others heading to the same place around your dates can see your name and dates — never your journal or exact location.'
                  : 'Sign in to find travellers heading the same way.'}
              </Text>
            </View>
            <Switch accessibilityLabel="Open to meet travellers" value={v.openToMeet && canConnect} onValueChange={o => set({ openToMeet: o })} disabled={!canConnect} />
          </View>
          {v.openToMeet && canConnect && (!v.startsOn || !v.destinationMatch) ? (
            <HelperText type="info">Tip: pick a listed destination and add dates so we can match you.</HelperText>
          ) : null}
        </>
      ) : null}

      {submitButton}
    </View>
  );
}

/** The cover on top of New journey: your photo (or the type's picture) with the title typed onto it. */
function CoverHero({
  uri,
  tripType,
  title,
  onTitle,
  onCover,
  point,
  onMove,
  onClose,
  coverSeed,
}: {
  coverSeed?: string;
  uri: string | null;
  tripType: string;
  title: string;
  onTitle: (t: string) => void;
  onCover: (uri: string | null) => void;
  point: CoverPoint | null;
  onMove: (point: CoverPoint) => void;
  onClose?: () => void;
}) {
  const { colors } = useAppTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { width } = usePageDimensions();
  const [busy, setBusy] = useState(false);
  const [cropping, setCropping] = useState(false);
  const choose = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const [photo] = await pickPhotos(false);
      if (photo) onCover(await persistCoverPhoto(photo.uri, photo));
    } catch (e) {
      toast(userMessage(e, 'Could not add the cover photo'));
    } finally {
      setBusy(false);
    }
  };
  const glass = {
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderRadius: 18,
    height: 36,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  } as const;
  return (
    <TripCover
      uri={uri}
      points={point ? [point] : null}
      onMove={uri ? (_i, p) => onMove(p) : undefined}
      art={coverArtFor(tripType, coverSeed)}
      gradient={[colors.heroStart, colors.heroEnd]}
      style={{
        height: 240 + insets.top,
        paddingTop: insets.top + 10,
        paddingHorizontal: 16,
        paddingBottom: 16,
        borderBottomLeftRadius: 26,
        borderBottomRightRadius: 26,
        overflow: 'hidden',
        justifyContent: 'space-between',
      }}
    >
      {/* Between the buttons and the words a finger reaches the photo, to move it. */}
      <View pointerEvents="box-none" style={{ gap: 8 }}>
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {onClose ? (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[glass, { width: 36, paddingHorizontal: 0, justifyContent: 'center' }]}
          >
            <Icon name="close" size={20} color="#fff" />
          </Pressable>
        ) : null}
        <View pointerEvents="none" style={{ flex: 1 }} />
        {uri ? (
          <Pressable
            onPress={() => setCropping(true)}
            accessibilityRole="button"
            accessibilityLabel="Crop the cover photo"
            style={[glass, { width: 36, paddingHorizontal: 0, justifyContent: 'center' }]}
          >
            <Icon name="crop" size={18} color="#fff" />
          </Pressable>
        ) : null}
        {uri ? (
          <Pressable
            onPress={() => onCover(null)}
            accessibilityRole="button"
            accessibilityLabel="Remove the cover photo"
            style={[glass, { width: 36, paddingHorizontal: 0, justifyContent: 'center' }]}
          >
            <Icon name="delete-outline" size={18} color="#fff" />
          </Pressable>
        ) : null}
        <Pressable onPress={choose} accessibilityRole="button" accessibilityLabel={uri ? 'Change the cover photo' : 'Add a cover photo'} style={glass}>
          {busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="image-edit-outline" size={18} color="#fff" />}
          <Text style={{ color: '#fff', fontWeight: '700' }}>{uri ? 'Change cover' : 'Add cover'}</Text>
        </Pressable>
      </View>
        {uri ? (
          <Text pointerEvents="none" style={{ color: '#ffffffd9', fontSize: 12, fontWeight: '600', textAlign: 'right', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 }}>
            Drag the photo to move it
          </Text>
        ) : null}
      </View>
      <View pointerEvents="box-none">
        <Text
          pointerEvents="none"
          style={{
            color: '#ffffffd9',
            fontSize: 12,
            fontWeight: '700',
            letterSpacing: 0.6,
          }}
        >
          JOURNEY TITLE
        </Text>
        <RNTextInput
          value={title}
          // A long name wraps onto the next line (it used to scroll out of sight); Return closes the
          // keyboard and a pasted line break becomes a space, so the name stays one line of text.
          onChangeText={t => onTitle(t.replace(/\s*\n+\s*/g, ' '))}
          multiline
          scrollEnabled={false}
          submitBehavior="blurAndSubmit"
          placeholder="Name your journey"
          placeholderTextColor="#ffffffa6"
          maxLength={120}
          accessibilityLabel="Journey title"
          testID="journey-title"
          // As a heading it is large already; larger still, its question took two lines and the second was cut off.
          maxFontSizeMultiplier={1.15}
          style={{
            color: '#fff',
            fontSize: title.length > 32 ? 22 : 28,
            lineHeight: title.length > 32 ? 28 : 34,
            fontWeight: '900',
            paddingVertical: 4,
            textShadowColor: 'rgba(0,0,0,0.35)',
            ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
            textShadowRadius: 6,
          }}
          returnKeyType="done"
        />
        <View
          style={{
            height: 2,
            borderRadius: 1,
            backgroundColor: '#ffffff80',
            width: 64,
          }}
        />
      </View>
      <PhotoCrop
        visible={cropping && Boolean(uri)}
        pictures={uri ? [{ uri, point: point ?? PHOTO_POINT, frame: { width: width - 32, height: COVER_HEIGHT } }] : []}
        onClose={() => setCropping(false)}
        onDone={([next]) => {
          setCropping(false);
          onMove(next);
        }}
      />
    </TripCover>
  );
}
