import { Image } from 'expo-image';
import { typedAmount } from '../../lib/amountInput';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type TextInput as RNTextInput } from 'react-native';
import { Button, Chip, IconButton, Text } from 'react-native-paper';
import { Menu } from '../../ui/Menu';
import { TextInput } from '../../ui/TextInput';
import { MOODS } from '../../components/MoodChips';
import { amountProblem, parseAmount, formatMoney } from '../../lib/momentMoney';
import { typingMention } from '../../lib/mentions';
import { useAppTheme } from '../../theme';
import { ChipSelect } from '../../ui/ChipSelect';
import { Icon } from '../../ui/Icon';
import { PlaceField } from '../../ui/PlaceField';
import { Sheet, SheetTextInput } from '../../ui/Sheet';
import type { Destination } from '../../content/destinations';
import { categoryLabel, EXPENSE_CATEGORIES } from '../../lib/expenseCategories';
import type { PickedPhoto } from './photoPicker';
import { WhenPicker } from '../../ui/WhenPicker';
import { toDayString } from '../../lib/format';
import { useStills } from '../../lib/clipStill';
import { clockOf, momentAt, whenLabel, whenProblem } from '../../lib/whenRules';

import { MoneySheet, type MomentMoney } from './MoneySheet';

export type { MomentMoney };

type Props = {
  placeholder: string;
  /** Changes to put the cursor in the box (a shortcut or widget asked for a new moment). */
  focusSignal?: number;
  text: string;
  onText: (t: string) => void;
  mood: string;
  onMood: (m: string) => void;
  photos: PickedPhoto[];
  onPhotos: (p: PickedPhoto[]) => void;
  onAddPhotos: () => void;
  money: MomentMoney | null;
  onMoney: (m: MomentMoney | null) => void;
  /** Trip Partners add no money: the budget is the owner's. Hides the money button. */
  noMoney?: boolean;
  /**
   * The moment's place: from the pin (where you are now; verified when the reading is trustworthy)
   * or typed after a long-press. It adds the moment to "Places visited".
   */
  place?: { name: string | null; region: string | null; countryCode: string | null; verified?: boolean } | null;
  onPlace?: (p: { name: string | null; region: string | null; countryCode: string | null } | null) => void;
  /** Tap the pin: use where you are now. */
  onPlaceHere?: () => void;
  /** What the box says about places that come by themselves: whether it may (location isn't allowed yet), or that it did. */
  autoPlace?: { ask: true; onAllow: () => void; onDecline: () => void } | { ask: false; onLink: boolean } | null;
  /** Finding where you are (the pin shows a spinner). */
  placeBusy?: boolean;
  currencySymbol: string;
  recording: boolean;
  /** Voice notes recorded for this moment, waiting for Save. */
  voiceCount?: number;
  onRemoveVoice?: (index: number) => void;
  voiceBusy: boolean;
  /** This moment holds as many voice notes as it can (the microphone rests). */
  voiceFull?: boolean;
  onToggleVoice: () => void;
  /** The phone is handing over photos you picked: a spinner tile shows in the tray. */
  addingPhotos?: boolean;
  /** While saving: how many photos are stored so far (the rest show a spinner). Null when not saving. */
  savedPhotos?: number | null;
  /** The moment's time, taken from its earliest photo. Shown like one you set; its × calls onNoPhotoTime. */
  photoTime?: string | null;
  /** Use the time now, not the photo's. */
  onNoPhotoTime?: () => void;
  /** A day and time you set for the moment (written up later): it beats the photo's time and now. */
  when?: string | null;
  onWhen?: (iso: string | null) => void;
  /** The journey's dates: the days offered when setting the time. */
  startsOn?: string | null;
  endsOn?: string | null;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  /** Usernames of the crew, offered while typing an @mention. */
  mentionable?: string[];
};


/**
 * The moment box. Whatever is added (photos, money, a recording) shows as small chips
 * and thumbnails above the text, like attachments in a chat box. The icons below add them.
 */
/** An attachment in the moment box: icon, words, and a remove button centred on the right. */
function TrayPill({ icon, label, onPress, onRemove, removeLabel, danger }: { icon?: string; label: string; onPress?: () => void; onRemove?: () => void; removeLabel?: string; danger?: boolean }) {
  const { colors } = useAppTheme();
  const fg = danger ? colors.danger : colors.onSurfaceVariant;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 34, maxWidth: '100%', borderRadius: 17, paddingLeft: 12, paddingRight: onRemove ? 4 : 12, gap: 6, backgroundColor: colors.surfaceVariant }}>
      <Pressable onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }} accessibilityRole={onPress ? 'button' : undefined}>
        {icon ? <Icon name={icon} size={16} color={danger ? fg : colors.primary} /> : null}
        <Text style={{ color: fg, fontWeight: '600', fontSize: 13, flexShrink: 1 }} maxFontSizeMultiplier={1.4} numberOfLines={1}>{label}</Text>
      </Pressable>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel={removeLabel ?? 'Remove'} style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close" size={15} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Under the words: places that come by themselves, asked or said once. */
function AutoPlaceLine({ line }: { line: NonNullable<Props['autoPlace']> }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, marginHorizontal: 10, marginBottom: 6, paddingLeft: 12, paddingRight: 6, paddingVertical: line.ask ? 2 : 8, borderRadius: 14, backgroundColor: colors.surfaceVariant }}>
      <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180, fontSize: 13, lineHeight: 18, color: colors.onSurfaceVariant }} accessibilityLiveRegion="polite">
        {line.ask
          ? 'Add the place you\u2019re at by itself on journeys?'
          : `The place you\u2019re at was added by itself.${line.onLink ? ' People with your trip link see it.' : ''} \u00d7 leaves it off; Settings can stop this.`}
      </Text>
      {line.ask ? (
        <View style={{ flexDirection: 'row' }}>
          <Button compact onPress={line.onDecline} textColor={colors.onSurfaceVariant}>No thanks</Button>
          <Button compact onPress={line.onAllow}>Yes</Button>
        </View>
      ) : null}
    </View>
  );
}

/** The money button and pill show the journey's own currency (₹ for INR, $ for USD...), not always ₹. */
export function moneyIcon(symbol: string): string {
  const s = symbol.trim();
  return s === '₹' ? 'currency-inr' : s.endsWith('$') ? 'currency-usd' : s === '€' ? 'currency-eur' : s === '£' ? 'currency-gbp' : s === '¥' ? 'currency-jpy' : 'cash';
}

/** The longest moment text (about two pages): plenty for a day, and quick to sync. */
export const MAX_MOMENT_TEXT = 5000;

export function MomentComposer(p: Props) {
  const inputRef = useRef<RNTextInput>(null);
  useEffect(() => {
    if (!p.focusSignal) return;
    const t = setTimeout(() => inputRef.current?.focus(), 350);
    return () => clearTimeout(t);
  }, [p.focusSignal]);
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  // Thumbnails that have finished drawing (big photos take a moment): the others show a ring.
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const still = useStills(p.photos);
  const [moodOpen, setMoodOpen] = useState(false);
  const [moneyOpen, setMoneyOpen] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [placeText, setPlaceText] = useState('');
  const [placeMatch, setPlaceMatch] = useState<Destination | undefined>(undefined);
  // "When did it happen?": a day of the journey and a time, for moments written up afterwards.
  const [whenOpen, setWhenOpen] = useState(false);
  const [whenDay, setWhenDay] = useState('');
  const [whenTime, setWhenTime] = useState('');
  const [whenError, setWhenError] = useState<string | null>(null);
  const openWhen = () => {
    const base = p.when ?? p.photoTime ?? new Date().toISOString();
    setWhenDay(toDayString(new Date(base)));
    setWhenTime(clockOf(base));
    setWhenError(null);
    setWhenOpen(true);
  };
  const applyWhen = () => {
    const iso = momentAt(whenDay, whenTime);
    const problem = whenProblem(iso);
    if (problem) return setWhenError(problem);
    p.onWhen?.(iso);
    setWhenOpen(false);
  };
  const voiceCount = p.voiceCount ?? 0;
  // The time the moment gets when it isn't "now": the one you set, else its earliest photo's.
  const at = p.when ?? p.photoTime ?? null;
  // Everything added is in sight at once, on as many lines as it takes. (It used to be one row to swipe
  // sideways: with two photos, a place and money in it, nobody saw that the voice note was there too.)
  const hasPictures = p.photos.length > 0 || Boolean(p.addingPhotos);
  const hasPills = Boolean(p.money) || p.recording || voiceCount > 0 || Boolean(at) || Boolean(p.place);
  // Up to ten pictures: from the fifth on they are a little smaller, so ten are two lines of five.
  const side = p.photos.length + (p.addingPhotos ? 1 : 0) > 4 ? 52 : 60;
  const thumb = { width: side, height: side, borderRadius: 12 };
  const openPlaceSheet = () => {
    setPlaceText(p.place?.name ?? '');
    setPlaceOpen(true);
  };
  // The chosen mood's emoji replaces the smiley button itself (no extra chip).
  const moodEmoji = p.mood ? p.mood.split(' ')[0] : '';

  const openMoney = () => setMoneyOpen(true);

  // Each tool has a one-word name under its icon, so ₹ (money spent) and the clock are easy to find.
  // The icon and name of what the moment already has are in the brand colour. A tap on the word does what the icon does.
  const named = (name: string, button: ReactNode, active: boolean, onPress: (() => void) | undefined) => (
    <View style={styles.toolCol}>
      {button}
      {/* Six names side by side: larger than this they became "Ph…", "Voi…" on a small phone. */}
      <Text style={[styles.toolName, { color: active ? colors.primary : colors.onSurfaceVariant }]} maxFontSizeMultiplier={1.3} numberOfLines={1} importantForAccessibility="no" accessibilityElementsHidden onPress={onPress} suppressHighlighting>
        {name}
      </Text>
    </View>
  );
  const tool = (icon: string, label: string, onPress: () => void, active = false, disabled = false, name = '') =>
    named(
      name,
      <IconButton
        icon={icon}
        size={22}
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={label}
        iconColor={active ? colors.primary : colors.onSurfaceVariant}
        style={{ margin: 0, backgroundColor: active ? colors.primaryContainer : 'transparent' }}
        accessibilityState={{ selected: active, disabled }}
      />,
      active,
      disabled ? undefined : onPress
    );

  return (
    // While you type, the box outline turns the brand colour so it's clear where the words go.
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: focused ? colors.primary : colors.border, borderWidth: focused ? 2 : 1, padding: focused ? 7 : 8 }]}>
      {hasPictures ? (
        <View style={styles.tray}>
          {p.photos.map((photo, i) => {
            // A ring while the thumbnail draws, and while saving until this photo is stored.
            const busy = !loaded[photo.uri] || (p.savedPhotos != null && i >= p.savedPhotos);
            return (
              <View key={photo.uri + i}>
                <Image
                  source={{ uri: still(photo) }}
                  style={[thumb, { backgroundColor: colors.surfaceVariant }]}
                  contentFit="cover"
                  accessibilityLabel={`${photo.video ? 'Video clip' : 'Photo'} ${i + 1}${busy ? ', loading' : ''}`}
                  onLoad={() => setLoaded(prev => (prev[photo.uri] ? prev : { ...prev, [photo.uri]: true }))}
                  onError={() => setLoaded(prev => ({ ...prev, [photo.uri]: true }))}
                />
                {photo.video && !busy ? (
                  <View style={[thumb, styles.playBadge]} pointerEvents="none">
                    <Icon name="play-circle" size={26} color="#fff" />
                  </View>
                ) : null}
                {busy ? (
                  <View style={[thumb, styles.busy]} pointerEvents="none">
                    <ActivityIndicator color="#fff" />
                  </View>
                ) : null}
                {p.savedPhotos == null ? (
                  <Pressable
                    onPress={() => p.onPhotos(p.photos.filter((_, j) => j !== i))}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${photo.video ? 'video clip' : 'photo'} ${i + 1}`}
                    hitSlop={{ top: 4, right: 4, bottom: 10, left: 10 }}
                    style={[styles.remove, { backgroundColor: colors.inverseSurface }]}
                  >
                    <Icon name="close" size={12} color={colors.inverseOnSurface} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {p.addingPhotos ? (
            <View style={[thumb, { backgroundColor: colors.surfaceVariant, alignItems: 'center', justifyContent: 'center' }]} accessibilityLabel="Adding photos" accessibilityRole="progressbar">
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : null}
        </View>
      ) : null}
      {hasPills ? (
        <View style={styles.tray}>
          {/* The time you set, or the one the photo brought along (tap it to change it, × for now). */}
          {at ? (
            <TrayPill
              icon="calendar-clock"
              label={whenLabel(at)}
              onPress={p.onWhen ? openWhen : undefined}
              onRemove={p.when ? () => p.onWhen?.(null) : p.onNoPhotoTime}
              removeLabel="Use the time now instead"
            />
          ) : null}
          {p.place ? (
            <TrayPill
              icon={p.place.verified ? 'map-marker-check' : 'map-marker'}
              label={p.place.name ?? 'Place'}
              onPress={openPlaceSheet}
              onRemove={() => p.onPlace?.(null)}
              removeLabel="Remove place"
            />
          ) : null}
          {p.money ? (
            <TrayPill
              icon={moneyIcon(p.currencySymbol)}
              label={`${formatMoney(p.money.amount, p.currencySymbol)} · ${categoryLabel(p.money.category)}`}
              onPress={openMoney}
              onRemove={() => p.onMoney(null)}
              removeLabel="Remove money"
            />
          ) : null}
          {Array.from({ length: voiceCount }, (_, i) => (
            <TrayPill key={`voice-${i}`} icon="microphone" label={voiceCount > 1 ? `Voice note ${i + 1}` : 'Voice note'} onRemove={() => p.onRemoveVoice?.(i)} removeLabel="Remove voice note" />
          ))}
          {/* Recording: tap anywhere on the pill to stop. */}
          {p.recording ? <TrayPill icon="record-circle" label="Recording · tap to stop" onPress={p.voiceBusy ? undefined : p.onToggleVoice} danger /> : null}
        </View>
      ) : null}

      <TextInput
        ref={inputRef}
        mode="flat"
        placeholder={p.placeholder}
        value={p.text}
        onChangeText={p.onText}
        multiline
        maxLength={MAX_MOMENT_TEXT}
        style={styles.input}
        underlineColor="transparent"
        activeUnderlineColor="transparent"
        // Paper takes the caret colour from the (transparent) underline: set it, or the caret is invisible on Android.
        cursorColor={colors.primary}
        selectionColor={colors.primary + '55'}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {(() => {
        // Typing "@" in a shared journey offers the crew's usernames.
        const typed = typingMention(p.text);
        const options = typed == null ? [] : (p.mentionable ?? []).filter(u => u.startsWith(typed) && u !== typed).slice(0, 6);
        if (!options.length || typed == null) return null;
        return (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 10, paddingBottom: 6 }}>
            {options.map(u => (
              <Chip key={u} compact icon="at" onPress={() => p.onText(p.text.slice(0, p.text.length - typed.length) + u + ' ')}>
                {u}
              </Chip>
            ))}
          </ScrollView>
        );
      })()}

      {p.autoPlace ? <AutoPlaceLine line={p.autoPlace} /> : null}

      <View style={styles.tools}>
        <Menu
          visible={moodOpen}
          onDismiss={() => setMoodOpen(false)}
          anchor={named(
            'Mood',
            moodEmoji ? (
              <Pressable
                onPress={() => setMoodOpen(true)}
                disabled={p.recording}
                accessibilityRole="button"
                accessibilityLabel={`Mood: ${p.mood}. Tap to change`}
                style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryContainer }}
              >
                <Text style={{ fontSize: 22 }}>{moodEmoji}</Text>
              </Pressable>
            ) : (
              <IconButton
                icon="emoticon-happy-outline"
                size={22}
                onPress={() => setMoodOpen(true)}
                disabled={p.recording}
                accessibilityLabel="Add a mood"
                iconColor={colors.onSurfaceVariant}
                style={{ margin: 0 }}
              />
            ),
            Boolean(moodEmoji),
            p.recording ? undefined : () => setMoodOpen(true)
          )}
        >
          {p.mood ? <Menu.Item key="none" title="No mood" leadingIcon="close" onPress={() => { p.onMood(''); setMoodOpen(false); }} /> : null}
          {MOODS.map(m => (
            <Menu.Item
              key={m}
              title={m}
              onPress={() => {
                p.onMood(m === p.mood ? '' : m);
                setMoodOpen(false);
              }}
            />
          ))}
        </Menu>
        {tool('camera-outline', 'Add photos', p.onAddPhotos, hasPictures, p.recording || Boolean(p.addingPhotos) || p.savedPhotos != null, 'Photo')}
        {tool(
          p.recording ? 'stop-circle' : 'microphone-outline',
          p.recording ? 'Stop recording' : p.voiceFull ? 'This moment holds all the voice notes it can' : 'Record a voice note',
          p.onToggleVoice,
          p.recording || voiceCount > 0,
          p.voiceBusy || (!p.recording && Boolean(p.voiceFull)),
          p.recording ? 'Stop' : 'Voice'
        )}
        {/* The pin: tap for where you are now (verified), long-press to type a place. */}
        {p.onPlace ? named(
          'Place',
          <IconButton
            icon={p.place ? 'map-marker' : 'map-marker-outline'}
            size={22}
            loading={p.placeBusy}
            onPress={p.onPlaceHere ?? openPlaceSheet}
            onLongPress={openPlaceSheet}
            disabled={p.recording || p.placeBusy}
            accessibilityLabel={p.onPlaceHere ? 'Add where you are now' : 'Add a place'}
            accessibilityHint={p.onPlaceHere ? 'Long-press to type a place instead' : undefined}
            iconColor={p.place ? colors.primary : colors.onSurfaceVariant}
            style={{ margin: 0, backgroundColor: p.place ? colors.primaryContainer : 'transparent' }}
            accessibilityState={{ selected: Boolean(p.place), disabled: p.recording || Boolean(p.placeBusy) }}
          />,
          Boolean(p.place),
          p.recording || p.placeBusy ? undefined : (p.onPlaceHere ?? openPlaceSheet)
        ) : null}
        {p.noMoney ? null : tool(moneyIcon(p.currencySymbol), p.money ? 'Change money spent' : 'Add money spent', openMoney, Boolean(p.money), p.recording, 'Money')}
        {p.onWhen ? tool('calendar-clock', at ? 'Change when it happened' : 'Set when it happened', openWhen, Boolean(at), p.recording, 'When') : null}
        <View style={{ flex: 1 }} />
        <IconButton
          icon="send"
          mode="contained"
          size={22}
          containerColor={colors.primary}
          iconColor={colors.onPrimary}
          onPress={p.onSave}
          loading={p.saving}
          disabled={!p.canSave || p.saving || p.recording || Boolean(p.addingPhotos)}
          accessibilityLabel="Save moment"
          // Level with the tool icons, which sit above their names.
          style={{ margin: 0, marginBottom: 14 }}
        />
      </View>

      {/* Place and money slide up from the bottom; typing lifts them above the keyboard. */}
      <Sheet visible={placeOpen} onDismiss={() => setPlaceOpen(false)} title="Where was this?" subtitle="Type the place and pick it from the list to add it to Places visited. Tap the pin instead to use where you are.">
        <PlaceField
          label="Place"
          inSheet
          value={placeText}
          onChange={(t, d) => {
            setPlaceText(t);
            setPlaceMatch(d);
          }}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          {p.place ? (
            <Button
              textColor={colors.danger}
              onPress={() => {
                p.onPlace?.(null);
                setPlaceOpen(false);
              }}
            >
              Remove place
            </Button>
          ) : null}
          <View style={{ flex: 1 }} />
          <Button
            mode="contained"
            disabled={!placeText.trim()}
            contentStyle={{ paddingHorizontal: 12 }}
            onPress={() => {
              p.onPlace?.({ name: placeText.trim(), region: placeMatch?.region ?? null, countryCode: placeMatch?.countryCode ?? null });
              setPlaceOpen(false);
            }}
          >
            Add place
          </Button>
        </View>
      </Sheet>
      <Sheet visible={whenOpen} onDismiss={() => setWhenOpen(false)} title="When did it happen?" subtitle="Writing it up later? Put it on the day it happened.">
        <WhenPicker
          startsOn={p.startsOn}
          endsOn={p.endsOn}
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 }}>
          <Button
            onPress={() => {
              p.onWhen?.(null);
              setWhenOpen(false);
            }}
          >
            Use now
          </Button>
          <View style={{ flex: 1 }} />
          <Button mode="contained" onPress={applyWhen} contentStyle={{ paddingHorizontal: 12, minHeight: 44 }}>
            Set time
          </Button>
        </View>
      </Sheet>
      <MoneySheet visible={moneyOpen} onDismiss={() => setMoneyOpen(false)} currencySymbol={p.currencySymbol} initial={p.money} onDone={p.onMoney} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 20, borderWidth: 1, padding: 8, marginBottom: 16 },
  tray: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 2 },
  playBadge: { position: 'absolute', top: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.18)' },
  busy: { position: 'absolute', top: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  remove: { position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  input: { backgroundColor: 'transparent', minHeight: 64, maxHeight: 180 },
  tools: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, paddingTop: 2 },
  toolCol: { alignItems: 'center', flexShrink: 1, minWidth: 34 },
  toolName: { fontSize: 10.5, fontWeight: '600', marginTop: -2, marginBottom: 2 },
});
