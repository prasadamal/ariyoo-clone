import { amountProblem } from '../../lib/momentMoney';
import { typedAmount } from '../../lib/amountInput';
import { capitalizeWords } from '../../lib/names';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, TextInput as RNTextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, HelperText, Switch, Text } from 'react-native-paper';
import { TextInput } from '../../ui/TextInput';
import type { Destination } from '../../content/destinations';
import { TRIP_TYPES } from '../../content/tripTypes';
import { useCanConnect } from '../../context/AuthContext';
import { POPULAR_CURRENCIES } from '../../lib/currencyMath';
import { matchDestination } from '../../lib/places';
import { useAppTheme } from '../../theme';
import { ChipSelect } from '../../ui/ChipSelect';
import { DateRangeField } from '../../ui/DateRangeField';
import { CoverPicker } from './CoverPicker';
import { pickPhotos } from './photoPicker';
import { persistCoverPhoto } from '../../lib/media';
import { useToast } from '../../context/ToastContext';
import { TripCover } from '../../ui/TripCover';
import { coverArtFor } from '../../ui/coverArt';
import { Icon } from '../../ui/Icon';
import { PlaceField } from '../../ui/PlaceField';
import { SOCIAL_ENABLED } from '../../lib/features';
import { pickContactName } from '../../lib/phoneLinks';
import { addCompanion } from '../../lib/phoneLinkRules';

export type TripFormValues = {
  title: string;
  destination: string;
  destinationMatch: Destination | undefined;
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
};

const CUSTOM = '__custom__';

export function TripForm({ initial, submitLabel, busy, onSubmit, layout = 'classic', onClose }: Props) {
  const { colors } = useAppTheme();
  const canConnect = useCanConnect();
  const [v, setV] = useState<TripFormValues>(initial);
  const [titleTouched, setTitleTouched] = useState(!!initial.title);
  const [contactError, setContactError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  // A type that isn't one of the built-in ones is your own ("Custom"): its name, or null.
  const [customType, setCustomType] = useState<string | null>(
    initial.tripType && !TRIP_TYPES.some(t => t.value === initial.tripType) ? (initial.tripType === 'custom' ? '' : initial.tripType) : null,
  );
  const set = (patch: Partial<TripFormValues>) => setV(prev => ({ ...prev, ...patch }));

  useEffect(() => {
    setV(initial);
    setTitleTouched(!!initial.title);
    setCustomType(initial.tripType && !TRIP_TYPES.some(t => t.value === initial.tripType) ? (initial.tripType === 'custom' ? '' : initial.tripType) : null);
  }, [initial.title, initial.destination]);

  const onDestination = (text: string, match: Destination | undefined) => {
    const patch: Partial<TripFormValues> = {
      destination: text,
      destinationMatch: match ?? matchDestination(text),
    };
    const d = patch.destinationMatch;
    if (d && !titleTouched) patch.title = d.name;
    if (d && v.currency === 'INR' && d.currency !== 'INR') patch.currency = d.currency;
    if (d && d.kinds.includes('trek') && v.tripType !== 'trek' && !titleTouched) patch.tripType = 'trek';
    set(patch);
  };

  const datesInvalid = !!(v.startsOn && v.endsOn && v.endsOn < v.startsOn);
  const budgetIssue = amountProblem(v.budget);
  const budgetInvalid = Boolean(budgetIssue);
  const canSubmit = v.title.trim().length > 0 && !datesInvalid && !budgetInvalid && !busy;

  const submitButton = (
    <Button mode="contained" onPress={() => onSubmit(v)} loading={busy} disabled={!canSubmit} style={{ marginTop: 8 }}>
      {submitLabel}
    </Button>
  );

  if (layout === 'cover') {
    return (
      <View>
        <CoverHero
          uri={v.coverUri}
          tripType={v.tripType}
          title={v.title}
          onTitle={t => {
            setTitleTouched(true);
            set({ title: t });
          }}
          onCover={uri => set({ coverUri: uri })}
          onClose={onClose}
        />
        <View style={{ padding: 16, gap: 12 }}>
          <PlaceField value={v.destination} onChange={onDestination} label="Going to" />
          <DateRangeField split startsOn={v.startsOn} endsOn={v.endsOn} onChange={r => set(r)} />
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
                set({ tripType: (customType ?? '').trim() || 'custom' });
              } else {
                setCustomType(null);
                set({ tripType: t });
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
                set({ tripType: clean.trim() || 'custom' });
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
            <Text style={{ color: colors.muted, flex: 1 }}>{more ? 'Less' : 'More: companions, currency, budget'}</Text>
            <Icon name={more ? 'chevron-up' : 'chevron-right'} size={20} color={colors.muted} />
          </Pressable>
          {more ? (
            <>
              <TextInput
                mode="outlined"
                label="Travelling with"
                placeholder="Arif, Neha"
                value={v.companions}
                onChangeText={t => set({ companions: capitalizeWords(t) })}
                maxLength={200}
                left={<TextInput.Icon icon="account-multiple-outline" />}
                right={
                  Platform.OS === 'android' ? (
                    <TextInput.Icon
                      icon="account-plus-outline"
                      accessibilityLabel="Pick from contacts"
                      onPress={async () => {
                        try {
                          const name = await pickContactName();
                          if (name)
                            set({
                              companions: addCompanion(v.companions, capitalizeWords(name)),
                            });
                        } catch (e) {
                          setContactError(e instanceof Error ? e.message : 'Could not open contacts');
                        }
                      }}
                    />
                  ) : undefined
                }
              />
              {contactError ? <HelperText type="error">{contactError}</HelperText> : null}
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: -6 }}>Names, separated by commas. Used to split costs in Budget.</Text>
              <Text style={{ fontWeight: '600', marginTop: 4 }}>Trip currency</Text>
              <ChipSelect
                scroll
                options={POPULAR_CURRENCIES.map(c => ({
                  value: c,
                  label: c,
                }))}
                value={v.currency}
                onChange={c => set({ currency: c })}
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
      />
      <PlaceField value={v.destination} onChange={onDestination} label="Going to" />
      <CoverPicker value={v.coverUri} onChange={uri => set({ coverUri: uri })} />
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
            set({ tripType: (customType ?? '').trim() || 'custom' });
          } else {
            setCustomType(null);
            set({ tripType: t });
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
            set({ tripType: clean.trim() || 'custom' });
          }}
          maxLength={24}
          autoFocus={!customType}
        />
      ) : null}
      <DateRangeField startsOn={v.startsOn} endsOn={v.endsOn} onChange={r => set(r)} />
      {datesInvalid ? <HelperText type="error">The end date is before the start date.</HelperText> : null}
      <TextInput
        mode="outlined"
        label="Travelling with"
        placeholder="Arif, Neha"
        value={v.companions}
        onChangeText={t => set({ companions: capitalizeWords(t) })}
        maxLength={200}
        left={<TextInput.Icon icon="account-multiple-outline" />}
        right={
          Platform.OS === 'android' ? (
            <TextInput.Icon
              icon="account-plus-outline"
              accessibilityLabel="Pick from contacts"
              onPress={async () => {
                try {
                  const name = await pickContactName();
                  if (name)
                    set({
                      companions: addCompanion(v.companions, capitalizeWords(name)),
                    });
                } catch (e) {
                  setContactError(e instanceof Error ? e.message : 'Could not open contacts');
                }
              }}
            />
          ) : undefined
        }
      />
      {contactError ? <HelperText type="error">{contactError}</HelperText> : null}
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: -6 }}>Names, separated by commas. Used to split costs in Budget.</Text>
      <Text style={{ fontWeight: '600', marginTop: 4 }}>Trip currency</Text>
      <ChipSelect scroll options={POPULAR_CURRENCIES.map(c => ({ value: c, label: c }))} value={v.currency} onChange={c => set({ currency: c })} />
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
  onClose,
}: {
  uri: string | null;
  tripType: string;
  title: string;
  onTitle: (t: string) => void;
  onCover: (uri: string | null) => void;
  onClose?: () => void;
}) {
  const { colors } = useAppTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const choose = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const [photo] = await pickPhotos(false);
      if (photo) onCover(await persistCoverPhoto(photo.uri, photo));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not add the cover photo');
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
      art={coverArtFor(tripType)}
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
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
        <View style={{ flex: 1 }} />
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
      <View>
        <Text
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
          onChangeText={onTitle}
          placeholder="Name your journey"
          placeholderTextColor="#ffffffa6"
          maxLength={120}
          accessibilityLabel="Journey title"
          testID="journey-title"
          style={{
            color: '#fff',
            fontSize: 28,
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
    </TripCover>
  );
}
