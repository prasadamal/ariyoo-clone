import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Button, Text } from 'react-native-paper';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '../../context/ToastContext';
import { autoPinTold, getAutoPinEnabled } from '../../lib/autoPin';
import { autoPinApplies, autoPlaceFits } from '../../lib/autoPinRules';
import { canAddMoments, canEditTrip, isPartnerTrip } from '../../lib/crew';
import { currencySymbol } from '../../lib/currencyMath';
import { isEverydayTrip } from '../../lib/everydayMemories';
import { categoryLabel } from '../../lib/expenseCategories';
import { formatDay, toDayString } from '../../lib/format';
import { placeHere } from '../../lib/herePlace';
import { uuid } from '../../lib/id';
import { getTrip, type LocalTrip } from '../../lib/localDb';
import { fileStillHere, loadMomentSort } from '../../lib/momentDraftStore';
import { formatMoney } from '../../lib/momentMoney';
import {
  addPhotos, addVoice, canBeOne, canBeSaved, canMove, changeMoment, gapRow, joinsWith, joinWithPrevious, LAST_ROW, leaveOut, MAX_VOICE_PER_MOMENT, momentRow,
  momentSaved, movePhoto, onlyWhatIsHere, photoCount, rowKeys, showAsMany, showAsOne, shownMoments, sortFiles, timeOf, type MomentSort, type SortMoment, type SortPhoto,
} from '../../lib/momentSort';
import { ON_COMPUTER, ON_WEB } from '../../lib/onTheWeb';
import { howFull, MOMENT_FULL, roomInMoment } from '../../lib/momentLimits';
import { MAX_PHOTOS_PER_MOMENT } from '../../lib/shareInRules';
import { track } from '../../lib/telemetry';
import { datesFollow } from '../../lib/tripDates';
import { userMessage } from '../../lib/userMessage';
import { useAppTheme } from '../../theme';
import { JourneyGone } from '../../ui/JourneyGone';
import { useDiscardGuard } from '../../ui/useDiscardGuard';
import { moneyIcon, TrayPill } from './MomentComposer';
import { MomentMenuBar, type MenuTool } from './MomentMenuBar';
import { MoneySheet } from './MoneySheet';
import { goodClips, IPHONE_HANDS_OVER, latePhotos, pickPhotos } from './photoPicker';
import { PlaceSheet } from './PlaceSheet';
import { PhotoStill, SortCard, shortTime } from './SortCard';
import { keepOnDesk, leaveDesk, onDesk, savedFromDesk } from './sortDesk';
import { storeMoment, photosKept } from './storeMoment';
import { useSortDrag } from './useSortDrag';
import { useVoiceNote } from './useVoiceNote';
import { WhenSheet } from './WhenSheet';

const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const PAD_TOP = 4;
/** Between the floating menu and what it lies next to. */
const MENU_GAP = 8;
const WRITE_AFTER_MS = 500;

/** "56 minutes later", from the last photo before to the next moment. */
function pauseBetween(before: SortMoment, next: SortMoment, fallback: string | null): string {
  const to = timeOf(next, fallback);
  const start = timeOf(before, fallback);
  if (!to || !start) return '';
  if (toDayString(new Date(start)) !== toDayString(new Date(to))) return 'Another day';
  const until = Date.parse(to);
  const from = Math.max(Date.parse(start), ...before.photos.map(p => (p.takenAt ? Date.parse(p.takenAt) : 0)).filter(t => t < until));
  const minutes = Math.max(0, Math.round((until - from) / 60_000));
  const hours = Math.floor(minutes / 60);
  return `${[hours ? many(hours, 'hour') : '', minutes % 60 || !hours ? many(minutes % 60, 'minute') : ''].filter(Boolean).join(' ')} later`;
}

/** On the button while it saves. It counts by itself, so the page with all its photos isn't drawn again for each of them. */
function SavingCount({ of, count }: { of: number; count: { current: (stored: number) => void } }) {
  const [stored, setStored] = useState(0);
  count.current = setStored;
  return <>{`Saving ${Math.min(stored + 1, of)} of ${many(of, 'photo')}…`}</>;
}

/**
 * Several photos from more than one time, sorted into moments: 10:30, 11:30, 12:00. Each can have its own words, mood, place,
 * money and voice notes; a photo held and dragged goes to another moment, or between two of them to one of its own. Or all of
 * it stays one moment. Nothing is in the journal before Save.
 */
export function SortMoments({ tripId }: { tripId: string }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [trip, setTrip] = useState<LocalTrip | null | undefined>(undefined);
  const [sort, setSort] = useState<MomentSort | null>(null);
  const [ready, setReady] = useState(false);
  // The last change that can be taken back, for as long as nothing else was changed since.
  const [undo, setUndo] = useState<{ before: MomentSort; after: MomentSort; said: string } | null>(null);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'mood' | 'place' | 'money' | 'when' | null>(null);
  const [picking, setPicking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [placeBusy, setPlaceBusy] = useState(false);
  /** While saving: how many photos there are to save. */
  const [saving, setSaving] = useState<{ of: number } | null>(null);
  const countStored = useRef<(stored: number) => void>(() => undefined);
  const saveLock = useRef(false);
  const [footer, setFooter] = useState(84);
  const [menuHeight, setMenuHeight] = useState(72);

  const latest = useRef(sort);
  latest.current = sort;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keep = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    return latest.current ? keepOnDesk(tripId, latest.current) : Promise.resolve();
  }, [tripId]);
  /** Every change goes through here: shown at once, and on the phone a moment later. */
  const put = useCallback(
    (next: MomentSort) => {
      if (next === latest.current) return;
      latest.current = next;
      setSort(next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void keep(), WRITE_AFTER_MS);
    },
    [keep]
  );
  const change = useCallback((f: (s: MomentSort) => MomentSort) => latest.current && put(f(latest.current)), [put]);

  // From the journal, or (the app was closed, the page reloaded) from the phone.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const found = await getTrip(tripId).catch(() => null);
      let here: MomentSort | null = onDesk(tripId);
      if (!here) {
        const stored = await loadMomentSort(tripId).catch(() => null);
        if (stored) {
          const { savedAt, ...kept } = stored;
          const files = sortFiles(kept);
          const there = new Set((await Promise.all(files.map(async f => ((await fileStillHere(f)) ? f : '')))).filter(Boolean));
          const left = onlyWhatIsHere(kept, uri => there.has(uri));
          here = left.sort;
          const late = kept.picking ? await goodClips(await latePhotos(kept.picking.source, savedAt, files), toast) : [];
          if (here && kept.picking && late.length) here = addPhotos(here, kept.picking.momentId, late, uuid).sort;
          if (here) here = { ...here, picking: null };
          if (alive && left.missing) toast(here ? `Your photos are back, but ${many(left.missing, 'file')} could not be found any more.` : 'Those photos can’t be found any more. Choose them again.');
        }
        if (alive && here) void keepOnDesk(tripId, here);
      }
      if (!alive) return;
      latest.current = here;
      setTrip(found);
      setSort(here);
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [tripId, toast]);

  // Off the screen Android runs no timer and may end the app: what is here is written at once.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') void keep();
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [keep]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else {
      // Opened by itself (a reloaded page): there is no journal under it that would clear the desk.
      const outcome = leaveDesk(tripId);
      if (outcome) void datesFollow(tripId, outcome.added, { offers: false });
      router.replace({ pathname: '/trip/[id]', params: { id: tripId } });
    }
  }, [tripId]);

  const everyday = trip ? isEverydayTrip(trip) : false;
  const moments = useMemo(() => (sort ? shownMoments(sort) : []), [sort]);
  const chosen = moments.find(m => m.id === selected) ?? null;
  const fallback = sort?.fallback ?? null;

  /** A change with a way back, said in the line under the title. */
  const step = (f: (s: MomentSort) => MomentSort, said: (after: MomentSort) => string) => {
    const before = latest.current;
    if (!before) return;
    const after = f(before);
    if (after === before) return;
    put(after);
    setOpenPhoto(null);
    setUndo({ before, after, said: said(after) });
  };
  const titleOf = (m: SortMoment) => {
    const t = timeOf(m, fallback);
    return t ? shortTime(t) : 'Now';
  };
  const whereIs = (s: MomentSort, photoId: string) => {
    const m = shownMoments(s).find(x => x.photos.some(p => p.id === photoId));
    return m ? titleOf(m) : '';
  };
  const moveTo = (photoId: string, to: string | 'new') =>
    step(s => movePhoto(s, photoId, to, uuid), s => (to === 'new' ? `New moment at ${whereIs(s, photoId)}` : `Moved to ${whereIs(s, photoId)}`));

  const rows = useMemo(() => rowKeys(moments), [moments]);
  const drag = useSortDrag({ sort, rows, padTop: PAD_TOP, onDrop: moveTo });
  const ghost = useAnimatedStyle(() => ({ transform: [{ translateX: drag.x.value - 40 }, { translateY: drag.y.value - 96 }, { rotate: '-4deg' }] }));
  const handlers = {
    lift: (photo: SortPhoto, x: number, y: number) => {
      setOpenPhoto(null);
      closeMenu();
      drag.lift(photo, x, y);
    },
    move: drag.move,
    end: drag.end,
  };

  // The voice note belongs to the moment whose menu it was started from, also if another one is opened meanwhile.
  const recordingFor = useRef<string | null>(null);
  const voice = useVoiceNote({
    count: chosen?.voices.length ?? 0,
    onKept: note => {
      const id = recordingFor.current;
      recordingFor.current = null;
      if (id) change(s => addVoice(s, id, note));
      // It stopped because Wayfare was left: no timer runs there.
      if (AppState.currentState !== 'active') void keep();
    },
  });
  const leave = useDiscardGuard((Boolean(sort?.touched) || voice.recording) && !saving);
  // Back while it saves waits for the end: the journal under it then hears of every moment.
  usePreventRemove(Boolean(saving), () => undefined);
  const closeMenu = () => {
    setSelected(null);
    setSheet(null);
  };
  const openMenu = (m: SortMoment) => {
    setOpenPhoto(null);
    setSheet(null);
    if (selected === m.id) return closeMenu();
    setSelected(m.id);
  };
  // The moment whose menu is open lies above the bar, not under it.
  const covered = menuHeight + MENU_GAP * 2;
  const { reveal } = drag;
  const show = useRef(() => undefined as void);
  show.current = () => (selected ? reveal(momentRow(selected), covered) : undefined);
  const showSoon = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Once the page has made room for it: also when the moment grew by what was added. */
  const keepInSight = useCallback(() => {
    if (showSoon.current) clearTimeout(showSoon.current);
    showSoon.current = setTimeout(() => show.current(), 60);
  }, []);
  useEffect(() => {
    if (selected) keepInSight();
  }, [selected, menuHeight, keepInSight]);
  useEffect(() => () => {
    if (showSoon.current) clearTimeout(showSoon.current);
  }, []);

  const morePhotos = async (m: SortMoment) => {
    if (picking) return;
    if (!roomInMoment(howFull(m.photos))) return void toast(MOMENT_FULL);
    try {
      const picked = await goodClips(
        await pickPhotos(true, source => {
          setPicking(true);
          // Android may close Wayfare while its camera is open: then the photo still finds its moment.
          change(s => ({ ...s, picking: { source, momentId: m.id } }));
          void keep();
        }, { videos: true, forMoment: true, limit: roomInMoment(howFull(m.photos)), onWaiting: IPHONE_HANDS_OVER ? setWaiting : undefined, say: toast }),
        toast
      );
      const now = latest.current;
      if (!now) return;
      const { sort: next, left } = addPhotos(now, m.id, picked, uuid);
      put({ ...next, picking: null });
      if (left) toast(`Added ${picked.length - left} of ${picked.length}: this moment is full.`);
    } catch (e) {
      change(s => ({ ...s, picking: null }));
      toast(userMessage(e, 'Could not add photos'));
    } finally {
      setPicking(false);
    }
  };
  const addHere = async (id: string) => {
    if (placeBusy) return;
    setPlaceBusy(true);
    try {
      const here = await placeHere();
      change(s => changeMoment(s, id, { place: here }));
    } catch (e) {
      toast(userMessage(e, 'Couldn’t find where you are'));
    } finally {
      setPlaceBusy(false);
    }
  };
  const onTool = (tool: MenuTool) => {
    if (!chosen) return;
    if (tool === 'mood') return setSheet(s => (s === 'mood' ? null : 'mood'));
    if (tool === 'photo') return void morePhotos(chosen);
    if (tool !== 'voice') return setSheet(tool);
    setSheet(null);
    if (!voice.recording) recordingFor.current = chosen.id;
    void voice.toggle();
  };

  // On a journey of your own, a moment that is happening now takes the place you are at by itself, as in the moment box.
  // Nothing is asked here: only where that was explained and allowed before.
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current || !trip || !sort || ON_COMPUTER) return;
    placed.current = true;
    const fits = (m: SortMoment, at: number) => !m.place && autoPlaceFits(at, timeOf(m, sort.fallback));
    if (!autoPinApplies({ on: true, everyday, canEdit: canEditTrip(trip), status: trip.status, startsOn: trip.starts_on, endsOn: trip.ends_on })) return;
    if (!shownMoments(sort).some(m => fits(m, Date.now()))) return;
    void (async () => {
      if (!(await getAutoPinEnabled()) || !(await autoPinTold())) return;
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      const here = perm?.granted ? await placeHere({ quiet: true }).catch(() => null) : null;
      if (here && !saveLock.current) change(s => ({ ...s, moments: s.moments.map(m => (fits(m, here.fixedAt) ? { ...m, place: here } : m)), one: s.one && fits(s.one, here.fixedAt) ? { ...s.one, place: here } : s.one }));
    })();
  }, [trip, sort, everyday, change]);

  const cancel = () => goBack();
  const save = async () => {
    const all = latest.current;
    if (saveLock.current || !all || !trip || voice.recording || picking) return;
    const list = shownMoments(all).filter(canBeSaved).map(m => m.id);
    if (!list.length) return;
    saveLock.current = true;
    Keyboard.dismiss();
    setOpenPhoto(null);
    closeMenu();
    let done = 0;
    let stored = 0;
    const of = photoCount({ ...all, moments: all.moments.filter(m => list.includes(m.id)) });
    setSaving({ of });
    try {
      for (const id of list) {
        // As it is now: words typed a moment ago belong to it.
        const m = shownMoments(latest.current!).find(x => x.id === id)!;
        const at = timeOf(m, all.fallback) ?? new Date().toISOString();
        await storeMoment(trip, m, at, () => countStored.current(++stored));
        await savedFromDesk(tripId, m, at, all.fallback);
        photosKept(m.photos);
        done += 1;
        latest.current = momentSaved(latest.current!, m.id);
        // Written now: closed right here, the next start must not offer this one again.
        await keepOnDesk(tripId, latest.current);
      }
      void track('moment_added');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setSaving(null);
      leave(goBack);
    } catch (e) {
      setSort(latest.current);
      toast(`${done ? `${many(done, 'moment')} saved, ${list.length - done} not yet. ` : ''}${userMessage(e, 'Could not save. Try again.')}`);
      saveLock.current = false;
      setSaving(null);
    }
  };

  if (!ready) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}><ActivityIndicator color={colors.primary} /></View>;
  if (!trip) return <JourneyGone />;
  if (!sort || !canAddMoments(trip)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.background }}>
        <Text style={{ textAlign: 'center' }}>No photos are waiting here.</Text>
        <Button mode="contained" onPress={goBack}>Back to the journey</Button>
      </View>
    );
  }

  const symbol = currencySymbol(trip.currency || 'INR');
  const partner = isPartnerTrip(trip);
  const count = photoCount(sort);
  const worth = moments.filter(canBeSaved);
  const days = new Set(moments.map(m => toDayString(new Date(timeOf(m, fallback) ?? Date.now()))));
  const oneDay = days.size === 1;
  const undoable = undo && undo.after === sort ? undo : null;
  const locked = Boolean(saving);

  const pillsOf = (m: SortMoment) => {
    const recordingHere = voice.recording && recordingFor.current === m.id;
    if (!m.when && !m.mood && !m.place && !m.money && !m.voices.length && !recordingHere) return null;
    const drop = (what: Parameters<typeof changeMoment>[2]) => () => change(s => changeMoment(s, m.id, what));
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {m.when ? <TrayPill light icon="calendar-clock" label={shortTime(m.when)} onRemove={drop({ when: null })} removeLabel="Use the photo’s time again" /> : null}
        {m.mood ? <TrayPill light label={m.mood} onRemove={drop({ mood: '' })} removeLabel="Remove mood" /> : null}
        {m.place ? <TrayPill light icon="map-marker" label={m.place.name ?? 'Place'} onRemove={drop({ place: null })} removeLabel="Remove place" /> : null}
        {m.money ? <TrayPill light icon={moneyIcon(symbol)} label={`${formatMoney(m.money.amount, symbol)} · ${categoryLabel(m.money.category)}`} onRemove={drop({ money: null })} removeLabel="Remove money" /> : null}
        {m.voices.map((v, i) => (
          <TrayPill light key={v.id} icon="microphone" label={m.voices.length > 1 ? `Voice note ${i + 1}` : 'Voice note'} onRemove={drop({ voices: m.voices.filter(x => x.id !== v.id) })} removeLabel="Remove voice note" />
        ))}
        {recordingHere ? <TrayPill light icon="record-circle" label="Recording · tap to stop" onPress={voice.busy ? undefined : () => void voice.toggle()} danger /> : null}
      </View>
    );
  };
  const actionsFor = (m: SortMoment) => {
    const photo = m.photos.find(p => p.id === openPhoto);
    if (!photo) return [];
    return [
      ...moments.filter(x => canMove(sort, photo.id, x.id)).map(x => ({ label: `Move to ${titleOf(x)}`, onPress: () => moveTo(photo.id, x.id) })),
      ...(canMove(sort, photo.id, 'new') ? [{ label: 'A moment of its own', onPress: () => moveTo(photo.id, 'new') }] : []),
      // The last one: nothing is left to sort, so back to the journey (asked first, if something was typed).
      { label: 'Leave it out', onPress: count > 1 ? () => step(s => leaveOut(s, photo.id), () => `${photo.video ? 'Clip' : 'Photo'} left out`) : cancel },
    ];
  };
  const hold = ON_COMPUTER ? 'Drag a photo to move it.' : 'Hold a photo to move it.';
  const segment = (label: string, on: boolean, onPress: () => void, disabled = false) => (
    <Pressable
      onPress={onPress}
      disabled={disabled || locked}
      accessibilityRole="tab"
      accessibilityState={{ selected: on, disabled: disabled || locked }}
      style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 22, backgroundColor: on ? colors.primary : 'transparent', opacity: disabled ? 0.45 : 1 }}
    >
      <Text style={{ fontWeight: '700', color: on ? colors.onPrimary : colors.onSurfaceVariant, textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
  const zone = (key: string) => {
    const on = drag.over === key;
    const photo = drag.lifted;
    if (!photo || !canMove(sort, photo.id, 'new')) return null;
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { marginVertical: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 2, borderStyle: on ? 'solid' : 'dashed', borderColor: on ? colors.secondary : colors.primary, backgroundColor: on ? colors.secondary : colors.background }]}>
        <Text style={{ fontWeight: '700', color: on ? colors.onSecondary : colors.primary }} numberOfLines={1}>{photo.takenAt ? `New moment at ${shortTime(photo.takenAt)}` : 'New moment'}</Text>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      <View style={styles.column}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: 10 }}>
          <View>
            <Text variant="titleLarge" style={{ fontWeight: '800' }} accessibilityRole="header">{sort.single ? `${many(count, 'photo')}, one moment` : `${many(count, 'photo')}, sorted by time`}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 28, gap: 10 }} accessibilityLiveRegion="polite">
              <Text style={{ flexShrink: 1, color: colors.muted }}>{undoable ? undoable.said : sort.single ? 'Tap + to add more to it.' : `${hold} Tap + to add more.`}</Text>
              {undoable ? (
                <Pressable
                  onPress={() => {
                    put(undoable.before);
                    setUndo(null);
                    setOpenPhoto(null);
                  }}
                  hitSlop={12}
                  accessibilityRole="button"
                >
                  <Text style={{ color: colors.primary, fontWeight: '800' }}>Undo</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: colors.surfaceVariant }}>
            {segment(many(sort.moments.length, 'moment'), !sort.single, () => { closeMenu(); setOpenPhoto(null); change(showAsMany); }, voice.recording)}
            {segment('Just 1 moment', sort.single, () => { closeMenu(); setOpenPhoto(null); change(s => showAsOne(s, uuid)); }, voice.recording || (!sort.single && !canBeOne(sort)))}
          </View>
          {!sort.single && !canBeOne(sort) ? <Text style={{ fontSize: 13, color: colors.muted }}>Too much for one moment: it holds {MAX_PHOTOS_PER_MOMENT} photos, 3 clips and {MAX_VOICE_PER_MOMENT} voice notes.</Text> : null}
        </View>

        <View ref={drag.area} collapsable={false} style={{ flex: 1 }} onLayout={e => drag.windowLayout(e.nativeEvent.layout.height)}>
          <KeyboardAwareScrollView
            ref={drag.list as React.Ref<never>}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingTop: PAD_TOP, paddingHorizontal: 16, paddingBottom: chosen ? covered : 8 }}
            bottomOffset={24}
            keyboardShouldPersistTaps="handled"
            // A photo that is held moves; the page under it does so only by itself, near its edges.
            scrollEnabled={ON_WEB || !drag.lifted}
            scrollEventThrottle={16}
            onScroll={e => drag.onScroll(e.nativeEvent.contentOffset.y)}
          >
            {moments.map((m, i) => {
              const title = titleOf(m);
              const at = timeOf(m, fallback);
              const day = at && !oneDay ? `${formatDay(toDayString(new Date(at)), { weekday: true })}, ` : '';
              const clips = m.photos.filter(p => p.video).length;
              const what = [m.photos.length - clips ? many(m.photos.length - clips, 'photo') : '', clips ? many(clips, 'clip') : ''].filter(Boolean).join(', ');
              const before = i ? moments[i - 1] : null;
              return (
                <View key={m.id}>
                  {before ? (
                    <View style={styles.gap} onLayout={e => drag.rowLayout(gapRow(m.id), e.nativeEvent.layout.height)}>
                      <View style={[styles.thread, { borderColor: colors.primary }]} />
                      <Text style={{ flex: 1, fontSize: 13, color: colors.muted }} numberOfLines={1}>{pauseBetween(before, m, fallback)}</Text>
                      {joinsWith(sort, m.id) ? (
                        <Button compact disabled={locked || voice.recording} onPress={() => step(s => joinWithPrevious(s, m.id, uuid), () => `Joined with ${titleOf(before)}`)} accessibilityLabel={`Join ${title} with ${titleOf(before)}`}>
                          Join
                        </Button>
                      ) : null}
                      {zone(gapRow(m.id))}
                    </View>
                  ) : null}
                  <View
                    onLayout={e => {
                      drag.rowLayout(momentRow(m.id), e.nativeEvent.layout.height);
                      if (selected === m.id) keepInSight();
                    }}
                    pointerEvents={locked ? 'none' : 'auto'}
                  >
                    <SortCard
                      moment={m}
                      title={title}
                      subtitle={`${day}${what}${m.when || m.at || !what ? '' : ' without a time'}`}
                      liftedId={drag.lifted?.id ?? null}
                      over={drag.over === momentRow(m.id)}
                      selected={selected === m.id}
                      openPhotoId={openPhoto}
                      canDrag={!sort.single && !locked && !voice.recording}
                      actions={actionsFor(m)}
                      pills={pillsOf(m)}
                      drag={handlers}
                      onTapPhoto={p => {
                        if (!voice.recording) closeMenu();
                        setOpenPhoto(now => (now === p.id ? null : p.id));
                      }}
                      onText={text => change(s => changeMoment(s, m.id, { text }))}
                      onMenu={() => openMenu(m)}
                      menuDisabled={locked || picking || (voice.recording && recordingFor.current !== m.id)}
                    />
                  </View>
                </View>
              );
            })}
            {sort.single ? null : <View style={styles.gap} onLayout={e => drag.rowLayout(LAST_ROW, e.nativeEvent.layout.height)}>{zone(LAST_ROW)}</View>}
          </KeyboardAwareScrollView>
          {drag.lifted ? (
            <Animated.View pointerEvents="none" style={[styles.ghost, ghost]}>
              <View style={{ flex: 1, borderRadius: 14, overflow: 'hidden' }}><PhotoStill photo={drag.lifted} /></View>
            </Animated.View>
          ) : null}
        </View>

        <View onLayout={e => setFooter(e.nativeEvent.layout.height)} style={[styles.footer, { borderColor: colors.border, backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Button onPress={cancel} disabled={locked} contentStyle={{ minHeight: 48, paddingHorizontal: 4 }}>Cancel</Button>
          <Button mode="contained" onPress={() => void save()} loading={locked} disabled={locked || voice.recording || picking || !worth.length} style={{ flex: 1, borderRadius: 26 }} contentStyle={{ minHeight: 50 }} labelStyle={{ fontSize: 16, fontWeight: '700' }}>
            {saving ? (saving.of > 1 ? <SavingCount of={saving.of} count={countStored} /> : 'Saving…') : `Save ${many(worth.length, 'moment')}`}
          </Button>
        </View>

        {chosen && !locked ? (
          <View pointerEvents="box-none" onLayout={e => setMenuHeight(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 10, right: 10, bottom: footer + MENU_GAP, alignItems: 'center' }}>
            <MomentMenuBar
              key={chosen.id}
              forWhat={titleOf(chosen)}
              tools={['mood', 'photo', 'voice', 'place', ...(partner ? [] : ['money' as const]), ...(everyday ? [] : ['when' as const])]}
              has={{ mood: Boolean(chosen.mood), voice: chosen.voices.length > 0, place: Boolean(chosen.place), money: Boolean(chosen.money), when: Boolean(chosen.when) }}
              moneyIcon={moneyIcon(symbol)}
              busy={picking || waiting ? 'photo' : placeBusy ? 'place' : voice.busy ? 'voice' : null}
              recording={voice.recording}
              onTool={onTool}
              moodOpen={sheet === 'mood'}
              mood={chosen.mood}
              onMood={mood => {
                change(s => changeMoment(s, chosen.id, { mood }));
                setSheet(null);
              }}
            />
          </View>
        ) : null}
      </View>

      <PlaceSheet
        visible={sheet === 'place'}
        onDismiss={() => setSheet(null)}
        initial={chosen?.place?.name ?? null}
        subtitle="Type the place and pick it from the list to add it to Places visited."
        onHere={chosen && autoPlaceFits(Date.now(), timeOf(chosen, fallback)) ? () => void addHere(chosen.id) : undefined}
        onDone={place => chosen && change(s => changeMoment(s, chosen.id, { place }))}
      />
      <MoneySheet visible={sheet === 'money'} onDismiss={() => setSheet(null)} currencySymbol={symbol} initial={chosen?.money ?? null} onDone={money => chosen && change(s => changeMoment(s, chosen.id, { money }))} />
      <WhenSheet
        visible={sheet === 'when'}
        onDismiss={() => setSheet(null)}
        initial={chosen ? timeOf(chosen, fallback) : null}
        startsOn={trip.starts_on}
        endsOn={trip.ends_on}
        onDone={when => chosen && change(s => changeMoment(s, chosen.id, { when }))}
        onReset={chosen?.when ? () => change(s => changeMoment(s, chosen.id, { when: null })) : undefined}
        resetLabel="Use the photo’s time"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  gap: { flexDirection: 'row', alignItems: 'center', height: 44, paddingLeft: 32 },
  thread: { position: 'absolute', left: 18, top: 0, bottom: 0, borderLeftWidth: 2, borderStyle: 'dotted', opacity: 0.4 },
  ghost: { position: 'absolute', left: 0, top: 0, width: 80, height: 80, borderRadius: 16, borderWidth: 3, borderColor: '#fff', backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 10 }, elevation: 14 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 10, borderTopWidth: 1 },
});
