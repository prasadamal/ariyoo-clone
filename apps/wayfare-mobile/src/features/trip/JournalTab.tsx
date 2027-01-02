import { track } from '../../lib/telemetry';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { datesAfterMoment, datesFollow, writtenNowIsNow, type Added, type DatesNews } from '../../lib/tripDates';
import { chooseOrder, chosenOrder, orderRead } from '../../lib/momentOrder';
import { ActivityIndicator, Alert, Animated, Keyboard, PanResponder, Pressable, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { Button, IconButton, Text } from 'react-native-paper';
import { Menu } from '../../ui/Menu';
import { uuid } from '../../lib/id';
import { useCanConnect, useSocial } from '../../context/AuthContext';
import { useSync } from '../../context/SyncContext';
import { useToast } from '../../context/ToastContext';
import { formatDay, toDayString } from '../../lib/format';
import { defaultMomentTime } from '../../lib/momentTime';
import { countEntries, deleteEntry, deleteExpense, getEntry, listEntries, listEntriesOnDay, listEntriesPage, listEntryMedia, listEntryTimes, listExpenses, moveMyPendingMoments, upsertEntry, upsertExpense, type LocalEntry, type LocalExpense, type LocalTrip } from '../../lib/localDb';
import { currencySymbol } from '../../lib/currencyMath';
import { totalsByMoment } from '../../lib/momentMoney';
import { heightAboveSea } from '../../lib/seaLevel';
import { MAX_PHOTOS_PER_MOMENT } from '../../lib/shareInRules';
import { MAX_VOICE_PER_MOMENT, startSort } from '../../lib/momentSort';
import { comesInSeveral, MAX_PHOTOS_AT_ONCE } from '../../lib/photoMoments';
import { fitsInMoment, howFull, howFullSaved, MOMENT_FULL, roomInMoment } from '../../lib/momentLimits';
import type { VoiceDraft } from '../../lib/voiceNote';
import { earliestTakenAt } from '../../lib/photoTime';
import { persistFile } from '../../lib/upload';
import { fetchWeatherSummary } from '../../lib/weather';
import { useAppTheme } from '../../theme';
import { EmptyState } from '../../ui/EmptyState';
import { MomentTile } from './MomentTile';
import { MomentComposer, type MomentMoney } from './MomentComposer';
import { asksWhereFrom, CLIPS_STAY_HERE, goodClips, IPHONE_HANDS_OVER, pickPhotos, type PhotoSource, type PickedPhoto } from './photoPicker';
import { goOnSorting, leaveDesk, sortPhotos, whenBoxSaved } from './sortDesk';
import { attachFile, keepPhotos, momentExpense, photosKept, pointOf, voiceFile, wordsFor } from './storeMoment';
import { useVoiceNote } from './useVoiceNote';
import { useKeptMoment } from './useKeptMoment';
import { emptyDraft, writtenAt } from '../../lib/momentDraft';
import { Pill } from '../../ui/Pill';
import { pillRowHeight } from '../../ui/TabStrip';
import { DayHeading } from '../../ui/DayHeading';
import { Icon } from '../../ui/Icon';
import { AFTER_TRIP, datePills, dayBucket, pillsInOrder, PRE_TRIP, swipeDay, tripDayLabel } from './dayStripCells';
import { TripGalleryCard } from './TripGalleryCard';
import { galleryAvailable } from '../../lib/galleryPhotos';
import { PhotoGrid } from './PhotoGrid';
import { placeFromCoords, type FoundPlace } from '../../lib/reverseGeocode';
import { pinFitsMoment } from '../../lib/fixTrust';
import { placeHere, type HerePlace } from '../../lib/herePlace';
import { autoPinTold, getAutoPinEnabled, setAutoPinEnabled, setAutoPinTold } from '../../lib/autoPin';
import { autoPinApplies, autoPlaceFits, momentHasContent, wordsLeft } from '../../lib/autoPinRules';
import { ON_COMPUTER } from '../../lib/onTheWeb';
import { canAddMoments, canEditTrip, isPartnerTrip, isSharedTrip } from '../../lib/crew';
import type { PersonFace } from '../../lib/partnerFaces';
import { PersonBadge } from '../../components/PersonBadge';
import { opensNewestFirst } from '../../lib/tripList';
import { closePartnerNews, partnerCanAdd, partnerNewsSeen } from '../../lib/tripPartners';
import { partnerNewsLine } from '../../lib/tripPartnersRules';
import { Notice } from '../../ui/Notice';
import { userMessage } from '../../lib/userMessage';
import { withJournalLock } from '../../lib/journalGate';
import { DEVICE } from '../../lib/device';

/** `everyday` is the private journal for ordinary days: no "Day n" counter, a daily prompt. */
const DAYS_PER_PAGE = 30;

/** crewNames: user id → "@username" for moments written by other people in a shared journey. */
type Props = {
  trip: LocalTrip;
  /** Reads the journey again; what it returns is done when the page shows it. */
  onChanged: () => void | Promise<unknown>;
  everyday?: boolean;
  crewNames?: Record<string, string>;
  /** The page calls this when you scroll near the bottom: the journal then loads its next moments. */
  registerLoadMore?: (loadMore: () => void) => void;
  /** Scroll the page to this position (within the journal) — used by the day-jump strip. */
  onJumpTo?: (y: number) => void;
  /** The cover's moments pill asks for the list, its photos pill for the grid (a new `at` each tap). */
  viewRequest?: { grid: boolean; at: number };
  /** From a shortcut or widget: open the moment box ready to type, or start a voice note. */
  startRequest?: { kind: 'compose' | 'record'; at: number };
  /** False while another tab of the journey is open (the journal stays mounted, hidden). */
  active?: boolean;
  /** Tells the page whether a moment is being written and not yet saved. */
  onDraftChange?: (hasDraft: boolean) => void;
  /** In a shared journey: each person's initials badge, by user id (yours too, under myId). */
  faces?: Record<string, PersonFace>;
  myId?: string | null;
  /** The owner of a journey with Trip Partners: who they are now. */
  partnerIds?: string[];
  /** For the owner: this person's moments can be taken out (not edited), also after they left the trip. */
  canTakeOut?: (authorId: string) => boolean;
  onTakeOut?: (entryId: string) => void;
  /** The owner's "Riya added 3 moments today" line, unless they switched it off. */
  partnerLine?: boolean;
};

/** A journey's moments load this many at a time as you scroll. */
const MOMENTS_PER_PAGE = 5;

async function currentFix() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;
  const last = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 200 });
  const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { ...pos.coords, altitude: heightAboveSea(pos.coords, Platform.OS) };
}

/** A bare icon in the row above the moments, as big to the finger as a button. */
function RowIcon({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 4, bottom: 4 }} style={({ pressed }) => ({ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Icon name={icon} size={22} color={colors.onSurfaceVariant} />
    </Pressable>
  );
}

export function JournalTab({ trip, onChanged, everyday = false, crewNames = {}, registerLoadMore, onJumpTo, viewRequest, startRequest, active = true, onDraftChange, faces, myId, partnerIds, canTakeOut, onTakeOut, partnerLine = false }: Props) {
  const { colors } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const toast = useToast();
  const canConnect = useCanConnect();
  const social = useSocial();
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const [text, setText] = useState('');
  const [mood, setMood] = useState('');
  // Location isn't attached to moments any more (the lookups cost more than they gave).
  const attachContext = false;
  // Which day's moments are shown (null: every day), and in which order.
  const [dayFilter, setDayFilter] = useState<string | null>(null);
  // On the road the newest first, once it is over from the first day, or the way someone turned it in this journey. The everyday
  // journal has its own order.
  const [chosen, setChosen] = useState(() => chosenOrder(trip.id));
  useEffect(() => {
    void orderRead.then(() => setChosen(chosenOrder(trip.id)));
  }, [trip.id]);
  const newestFirst = !everyday && opensNewestFirst(trip, chosen);
  const turnAround = (on: boolean) => {
    setSortOpen(false);
    setLimit(MOMENTS_PER_PAGE);
    setChosen(on ? 'newest' : 'oldest');
    void chooseOrder(trip.id, on ? 'newest' : 'oldest');
  };
  const [sortOpen, setSortOpen] = useState(false);
  // Moments as a list, or every photo as a grid.
  const [grid, setGrid] = useState(false);
  useEffect(() => {
    if (viewRequest) setGrid(viewRequest.grid);
  }, [viewRequest]);
  const [focusSignal, setFocusSignal] = useState(0);
  const [money, setMoney] = useState<MomentMoney | null>(null);
  // The moment's place: where you are now (the pin) or typed (long-press the pin).
  const [typedPlace, setTypedPlace] = useState<FoundPlace | HerePlace | null>(null);
  const [placeBusy, setPlaceBusy] = useState(false);
  const addPlaceHere = async () => {
    if (placeBusy) return;
    setPlaceBusy(true);
    try {
      const here = await placeHere();
      setTypedPlace(here);
      toast(`Added ${here.name ?? 'this place'}`);
    } catch (e) {
      toast(userMessage(e, 'Couldn\u2019t find where you are'));
    } finally {
      setPlaceBusy(false);
    }
  };
  // During a journey of your own, a moment takes the phone's location by itself once it has something
  // in it (Settings › Privacy and security › Pin moments during journeys). It shows in the box like a tapped
  // pin, and taking it off there keeps this moment without one. Without permission a line in the box asks first; after a yes there,
  // the phone's or browser's own question comes straight away (Safari asks again every time Wayfare is opened). Either way
  // at most one question per opening. It stays quiet when there's no fix.
  const [autoPlace, setAutoPlace] = useState<HerePlace | null>(null);
  // ask: location isn't allowed yet; told: said once, with the first place that came by itself.
  const [autoLine, setAutoLine] = useState<'ask' | 'told' | null>(null);
  const autoAsked = useRef(false);
  const [autoOff, setAutoOff] = useState(false);
  const autoFix = useRef<Promise<HerePlace | null> | null>(null);
  const [expenses, setExpenses] = useState<LocalExpense[]>([]);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  // The phone is handing over picked photos (a spinner tile shows in the moment box).
  const [picking, setPicking] = useState<PhotoSource | null>(null);
  const addingPhotos = picking != null;
  // An iPhone's web page: its photo menu is open, or it is still handing over what was chosen there.
  const [waiting, setWaiting] = useState(false);
  // While saving, how many of the moment's photos are stored so far.
  const [savedPhotos, setSavedPhotos] = useState<number | null>(null);
  // The moment takes its earliest photo's time (shown in the box); "Set when it happened" overrides it.
  const [usePhotoTime, setUsePhotoTime] = useState(true);
  const photoTime = usePhotoTime ? earliestTakenAt(photos.map(p => p.takenAt)) : null;
  // A day and time set by hand (a moment written up after it happened): beats the photo's time.
  const [chosenWhen, setChosenWhen] = useState<string | null>(null);
  // A journey that's over (added later or written up at home), or an earlier day picked above: a
  // new moment goes on that day, not today. Shown in the box, so it's never a surprise.
  // "Use now" (or the time pill's x) wins over the journey's default day, until the moment is saved
  // or another day is picked.
  const [useNow, setUseNow] = useState(false);
  useEffect(() => setUseNow(false), [dayFilter]);
  const pickWhen = (w: string | null) => {
    setChosenWhen(w);
    setUseNow(w == null);
    // "Use now" is meant for the photo's time too: until now the moment still got the photo's.
    if (w == null && photoTime) setUsePhotoTime(false);
  };
  // No photo left: the next one brings its own time again.
  useEffect(() => {
    if (!photos.length) setUsePhotoTime(true);
  }, [photos.length]);
  // Dates that came from what is in the journey and ended only lately: you may still be on it, so what is written now is from now.
  const [nowIsNow, setNowIsNow] = useState(false);
  const defaultWhen = everyday || useNow ? null : defaultMomentTime({ day: dayFilter, startsOn: trip.starts_on, endsOn: nowIsNow ? null : trip.ends_on });
  const [saving, setSaving] = useState(false);
  // A second tap on Save while the first is still running does nothing (checked before any await).
  const saveLock = useRef(false);
  const saveAttempt = useRef<{ entryId: string; expenseId: string | null } | null>(null);
  // Voice notes recorded for the moment being written; saved with it, like photos.
  const [voices, setVoices] = useState<VoiceDraft[]>([]);
  const { recording, busy: voiceBusy, toggle: toggleVoice, latest: toggleVoiceRef } = useVoiceNote({ count: voices.length, onKept: note => setVoices(prev => [...prev, note]) });
  const [mediaKey, setMediaKey] = useState(0);
  // Years of daily pages would render all at once; show recent days and load older ones on request.
  const [shownDays, setShownDays] = useState(DAYS_PER_PAGE);

  // Journeys: the first moments, then more as you scroll. The everyday journal keeps its own day paging.
  const [limit, setLimit] = useState(MOMENTS_PER_PAGE);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // Every moment's time (cheap) for the day strip; where each day sits on screen; a day we're heading to.
  const [times, setTimes] = useState<string[]>([]);
  const dayY = useRef<Record<string, number>>({});
  const [jumpTo, setJumpTo] = useState<string | null>(null);

  // Only the list asked for last is shown: one still asked for with the dates or the number of moments from before comes too late.
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    if (everyday) {
      const all = await listEntries(trip.id);
      if (mine !== asked.current) return;
      setEntries(all);
    } else {
      const [page, count, all] = await Promise.all([
        dayFilter === PRE_TRIP || dayFilter === AFTER_TRIP
          ? listEntries(trip.id).then(list => {
              // Pre-trip / After trip: every moment before (or after) the journey, whatever the day.
              const first = list[0] ? toDayString(new Date(list[0].recorded_at)) : null;
              const start = trip.starts_on ?? first;
              const end = trip.starts_on ? trip.ends_on : null;
              return list.filter(e => dayBucket(toDayString(new Date(e.recorded_at)), start, end) === dayFilter);
            })
          : dayFilter
            ? listEntriesOnDay(trip.id, dayFilter)
            : listEntriesPage(trip.id, limit, newestFirst),
        countEntries(trip.id),
        listEntryTimes(trip.id),
      ]);
      if (mine !== asked.current) return;
      setEntries(page);
      setTotal(count);
      setTimes(all.map(r => r.recorded_at));
      setLoadingMore(false);
    }
    setExpenses(await listExpenses(trip.id));
  }, [trip.id, trip.starts_on, trip.ends_on, everyday, limit, dayFilter, newestFirst]);
  useEffect(() => {
    let alive = true;
    void writtenNowIsNow(trip).then(yes => alive && setNowIsNow(yes));
    return () => {
      alive = false;
    };
  }, [trip]);
  /** What was added (and is said first) may have set or moved the journey's dates: that is said too, with the way back. */
  const sayDates = (news: DatesNews | null, first = '') => {
    const text = [first, news?.said].filter(Boolean).join(' ');
    if (!text) return;
    toast(text, news ? { label: news.label, onPress: () => void news.act().then(onChanged, () => toast('Could not change the dates. Try again.')) } : undefined);
  };

  useEffect(() => {
    load();
  }, [load]);
  // Back from editing a moment (its time, words or place): show the change straight away.
  // (Only on coming back: the first focus is the load above.)
  const loadRef = useRef(load);
  loadRef.current = load;
  /**
   * New moments are in the journey. Its dates may move with them, and then the page gets those first: a new moment stands under
   * its own day at once. Under "Pre-trip" for a blink, it would be drawn twice, and a menu just opened on it would be gone.
   */
  const showAdded = async (added: readonly Added[], count = 1, said = '') => {
    const news = await datesFollow(trip.id, added);
    const moved = news?.kind === 'set';
    if (moved) await Promise.resolve(onChanged()).catch(() => undefined);
    // A new moment is the latest, so it sits at the end: show everything down to it.
    if (!everyday) setLimit(total + count);
    await loadRef.current();
    sayDates(news, said);
    if (!moved) void onChanged();
  };
  const focused = useRef(false);
  // Photos are being sorted into moments, on a page of their own (sortDesk).
  const sorting = useRef(false);
  const backFromSorting = useRef<() => void>(() => undefined);
  useFocusEffect(
    useCallback(() => {
      if (sorting.current) backFromSorting.current();
      else if (focused.current) loadRef.current();
      focused.current = true;
    }, [])
  );
  // Android closed the app (or the page was reloaded) while photos were being sorted: back to them.
  const lookedForSorting = useRef(false);
  useEffect(() => {
    if (!active || lookedForSorting.current) return;
    lookedForSorting.current = true;
    void goOnSorting(trip.id).then(on => {
      if (on) sorting.current = true;
    });
  }, [active, trip.id]);
  // Back from another tab (Budget may have changed or removed money on a moment): show it as it is now.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) {
      loadRef.current();
      setMediaKey(k => k + 1);
    }
    wasActive.current = active;
  }, [active]);

  // A backup has ended: show what it brought (a Trip Partner's moment, a photo from your other phone).
  const { lastSyncAt } = useSync();
  const shownSync = useRef(lastSyncAt);
  useEffect(() => {
    if (lastSyncAt === shownSync.current) return;
    shownSync.current = lastSyncAt;
    void loadRef.current();
    setMediaKey(k => k + 1);
  }, [lastSyncAt]);

  const hasMore = !everyday && !dayFilter && entries.length < total;
  const loadMore = useCallback(() => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setLimit(n => n + MOMENTS_PER_PAGE);
  }, [hasMore, loadingMore]);
  useEffect(() => {
    registerLoadMore?.(loadMore);
  }, [registerLoadMore, loadMore]);

  const attachPhotos = async (entryId: string, picked: PickedPhoto[], onStored?: (count: number) => void) => {
    let count = 0;
    await keepPhotos(picked, uuid, async file => {
      await attachFile(trip.id, entryId, file);
      onStored?.(++count);
    });
  };

  /** The money typed into the composer becomes an expense tied to this moment. */
  const attachMoney = async (entryId: string, at: string) => {
    const attempt = saveAttempt.current;
    if (!money) {
      // Money was on an earlier try that failed, then taken off the moment: it goes too.
      if (attempt?.expenseId) {
        await deleteExpense(attempt.expenseId);
        attempt.expenseId = null;
      }
      return;
    }
    const expenseId = attempt?.expenseId ?? uuid();
    if (attempt) {
      attempt.expenseId = expenseId;
      // Closed right here, the next Save must still find this expense and not add a second one.
      keepMoment();
    }
    await upsertExpense(momentExpense(trip, expenseId, entryId, money, at));
  };

  const createEntry = async (body: string, withMoney = true, at: string | null = null, pin: FoundPlace | HerePlace | null = typedPlace) => {
    // The moment's time: now, or when its earliest photo was taken.
    const now = at ?? new Date().toISOString();
    let weather: string | null = null;
    let coords: Location.LocationObjectCoords | null = null;
    // A place typed or picked from the list (no GPS needed).
    let place: FoundPlace | null = pin;
    if (attachContext) {
      try {
        coords = await currentFix();
        if (coords) {
          // Weather and the place (city, state, country) are looked up together.
          const [w, p] = await Promise.all([
            fetchWeatherSummary(coords.latitude, coords.longitude).catch(() => null),
            placeFromCoords(coords.latitude, coords.longitude),
          ]);
          weather = w;
          place = p;
        }
      } catch {
        // offline / no fix — the entry still saves
      }
    }
    const point = pointOf(pin, now);
    if (!coords && point) coords = { ...point, accuracy: null, altitudeAccuracy: null, heading: null, speed: null };
    const entry: LocalEntry = {
      // Tapping Save again after a failed try updates the same moment instead of writing a second one.
      id: saveAttempt.current?.entryId ?? uuid(),
      trip_id: trip.id,
      recorded_at: now,
      body,
      mood: mood || null,
      place_name: place?.name ?? null,
      weather,
      region: place?.region ?? null,
      country_code: place?.countryCode ?? null,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      altitude_m: coords?.altitude ?? null,
      sync_status: 'pending',
      // When it was saved, not when it happened: a second try must count as newer than the first.
      updated_at: new Date().toISOString(),
    };
    await upsertEntry(entry);
    if (withMoney) await attachMoney(entry.id, now);
    return entry;
  };

  // The time this moment gets: set by hand, its photo's, or the chosen day's (null: now).
  const momentAt = chosenWhen ?? photoTime ?? defaultWhen;
  const autoHere = autoPlace && autoPlaceFits(autoPlace.fixedAt, momentAt) ? autoPlace : null;
  // A computer only guesses where it is, so there a place stays a tap.
  const autoWanted =
    !typedPlace && !autoPlace && !autoOff && !ON_COMPUTER && autoPlaceFits(Date.now(), momentAt) &&
    autoPinApplies({ on: true, everyday, canEdit: canEditTrip(trip), status: trip.status, startsOn: trip.starts_on, endsOn: trip.ends_on }) &&
    momentHasContent({ text, photos: photos.length, voices: voices.length, money: Boolean(money) });
  const readAutoPlace = (mayAsk = true) => {
    // One reading per moment: a failed one isn't tried again until the next moment. The setting is read each time, so
    // switching it off counts at once.
    let run: Promise<HerePlace | null> | null = null;
    run = (async () => {
      if (!(await getAutoPinEnabled())) return null;
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (!perm?.granted) {
        // Only who was never asked: a "no" given to the phone stays a no.
        if (!mayAsk || perm?.status !== 'undetermined' || autoAsked.current || autoFix.current !== run) return null;
        autoAsked.current = true;
        if (!(await autoPinTold())) {
          if (autoFix.current === run) setAutoLine('ask');
          return null;
        }
      }
      // Allowed already: read without a window of the phone's, which would close the keyboard. Otherwise its question comes now.
      return placeHere({ quiet: Boolean(perm?.granted) }).catch(() => null);
    })();
    autoFix.current = run;
    void run.then(async here => {
      // Saved, emptied or another moment started meanwhile: the reading belongs to none of them.
      if (autoFix.current !== run || !here) return;
      setAutoPlace(here);
      if (!(await autoPinTold()) && autoFix.current === run) setAutoLine('told');
    });
  };
  const wanted = useRef(autoWanted);
  wanted.current = autoWanted;
  // Words: once the typing rests, so no question cuts into it. A photo, a voice note or money: at once.
  const onlyWords = !photos.length && !voices.length && !money;
  useEffect(() => {
    if (!autoWanted || autoFix.current) return;
    const t = setTimeout(() => { if (!autoFix.current) readAutoPlace(); }, onlyWords ? 1_200 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoWanted, onlyWords, text]);
  const allowAutoPlace = async () => {
    setAutoLine(null);
    const perm = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (!perm?.granted) return;
    await setAutoPinTold(); // the line it was allowed in has said it
    if (wanted.current) readAutoPlace();
  };
  const declineAutoPlace = () => {
    setAutoLine(null);
    setAutoPinEnabled(false).then(
      () => toast('OK, only when you tap Place. Settings can turn it on.'),
      () => toast('Couldn\u2019t save that. Try again in Settings.')
    );
  };
  const forgetAutoPin = () => {
    autoFix.current = null;
    setAutoPlace(null);
    setAutoOff(false);
    setAutoLine(null);
  };

  const hasDraft = Boolean(text.trim() || photos.length || money || voices.length || typedPlace || recording);
  useEffect(() => {
    // An emptied box starts a new moment. Without this, a Save that failed earlier left its ids
    // behind, and the next moment written here replaced that half-saved one (and took its photos).
    if (!hasDraft) {
      saveAttempt.current = null;
      forgetAutoPin();
    }
    onDraftChange?.(hasDraft);
  }, [hasDraft, onDraftChange]);
  useEffect(() => () => onDraftChange?.(false), [onDraftChange]);
  // Android can close Wayfare while a moment is being written (most often with the camera open): it
  // is kept on the phone meanwhile, and comes back when the journey is opened again.
  const kept = useMemo(
    () => ({ text, mood, photos, money, voices, place: typedPlace, usePhotoTime, chosenWhen, useNow, noAutoPlace: autoOff, picking }),
    [text, mood, photos, money, voices, typedPlace, usePhotoTime, chosenWhen, useNow, autoOff, picking]
  );
  const keepMoment = useKeptMoment(trip.id, {
    draft: kept,
    empty: !picking && emptyDraft(kept),
    active,
    attempt: saveAttempt,
    say: toast,
    onBack: (d, missing) => {
      saveAttempt.current = d.attempt;
      setText(d.text);
      setMood(d.mood);
      setPhotos(d.photos.slice(0, MAX_PHOTOS_PER_MOMENT));
      setMoney(d.money);
      setVoices(d.voices);
      setTypedPlace(d.place);
      setUsePhotoTime(d.usePhotoTime);
      setChosenWhen(d.chosenWhen ?? (everyday || defaultWhen ? null : writtenAt(d)));
      setUseNow(d.useNow);
      setAutoOff(d.noAutoPlace === true);
      if (missing) toast(`Your unsaved moment is back, but ${missing === 1 ? 'one photo or voice note is' : `${missing} photos or voice notes are`} no longer on this ${DEVICE}.`);
      else if (!emptyDraft(d)) toast('Your unsaved moment is back.');
    },
  });

  /** Everything but the words: what is saved is not in the box any more. */
  const emptyBox = () => {
    setMood('');
    setPhotos([]);
    setVoices([]);
    setMoney(null);
    setTypedPlace(null);
    forgetAutoPin();
    setUsePhotoTime(true);
    setChosenWhen(null);
    setUseNow(false);
  };

  const save = async () => {
    if (saveLock.current || addingPhotos) return;
    // Kept across a failed try (photo or voice note not stored): the next Save reuses its ids.
    if (!saveAttempt.current) saveAttempt.current = { entryId: uuid(), expenseId: null };
    // A place on its own is a moment too: tap the pin and Save to check in ("I was in Mumbai").
    if (recording || (!text.trim() && !photos.length && !money && !voices.length && !typedPlace)) return;
    saveLock.current = true;
    setSaving(true);
    keepMoment();
    try {
      // A pin still being read for this moment gets a moment more; after that it saves without one.
      let pin: FoundPlace | HerePlace | null = typedPlace ?? autoHere;
      if (!pin && autoWanted) {
        if (!autoFix.current) readAutoPlace(false);
        const here = await Promise.race([autoFix.current, new Promise<null>(resolve => setTimeout(() => resolve(null), 2_500))]);
        if (here && autoPlaceFits(here.fixedAt, momentAt)) pin = here;
      }
      if (autoLine === 'told') void setAutoPinTold();
      const entry = await createEntry(wordsFor({ text, photos, voices, money, place: typedPlace }), true, chosenWhen ?? photoTime ?? defaultWhen, pin);
      if (photos.length) {
        setSavedPhotos(0);
        let stored = 0;
        try {
          await attachPhotos(entry.id, photos, n => {
            stored = n;
            setSavedPhotos(n);
            keepMoment({ photos: photos.slice(n) });
          });
        } finally {
          // Photos already stored are in the moment now: a retry adds only the rest.
          if (stored && stored < photos.length) setPhotos(prev => prev.slice(stored));
        }
        photosKept(photos);
      }
      for (const v of voices) await attachFile(trip.id, entry.id, voiceFile(v));
      saveAttempt.current = null;
      // The photo grid (if open) shows the new moment's photos.
      if (photos.length) setMediaKey(k => k + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      // Typed on while it was being saved: those words are the start of the next moment.
      setText(now => wordsLeft(now, text));
      void track('moment_added');
      emptyBox();
      // Its photos are in: the box takes the next ones while the page is brought up to date.
      setSavedPhotos(null);
      // The keyboard steps aside so the moment just saved can be seen.
      Keyboard.dismiss();
      await showAdded([{ id: entry.id, at: entry.recorded_at, known: !photos.length || useNow || Boolean(chosenWhen ?? photoTime ?? defaultWhen) || photos.some(p => p.fromCamera) }]);
    } catch (e) {
      toast(userMessage(e, 'Could not save entry'));
    } finally {
      saveLock.current = false;
      setSavedPhotos(null);
      setSaving(false);
    }
  };

  const boxSaved = useRef<() => void>(() => undefined);
  boxSaved.current = () => {
    saveAttempt.current = null;
    setText('');
    emptyBox();
  };
  useEffect(() => whenBoxSaved(trip.id, () => boxSaved.current()), [trip.id]);
  backFromSorting.current = () => {
    sorting.current = false;
    const outcome = leaveDesk(trip.id);
    if (outcome) {
      setMediaKey(k => k + 1);
      void showAdded(outcome.added, outcome.saved, `${outcome.saved} moment${outcome.saved === 1 ? '' : 's'} added.`);
    } else void loadRef.current();
  };

  const addPhotosToDraft = async () => {
    if (addingPhotos) return;
    // Photos of several times become several moments, unless this one's time was set by hand: then they all belong to it.
    // One that was saved halfway (its last Save failed) stays one as well: part of it is in the journal already.
    const mayBeSeveral = usePhotoTime && !chosenWhen && !saveAttempt.current;
    if (!mayBeSeveral && photos.length >= MAX_PHOTOS_PER_MOMENT) {
      toast(`A moment holds up to ${MAX_PHOTOS_PER_MOMENT} photos. Save this one and start another.`);
      return;
    }
    try {
      const chosen = await goodClips(
        await pickPhotos(true, setPicking, {
          videos: true,
          forMoment: true,
          onWaiting: IPHONE_HANDS_OVER ? setWaiting : undefined,
          limit: mayBeSeveral ? MAX_PHOTOS_AT_ONCE : roomInMoment(howFull(photos)),
          say: toast,
        }),
        toast
      );
      if (chosen.length && mayBeSeveral && comesInSeveral([...photos, ...chosen])) {
        // The box stays as it is until they are saved: Cancel there leads back to it.
        sorting.current = true;
        sortPhotos(trip.id, startSort([...photos, ...chosen], { inBox: photos.length, box: { text, mood, place: typedPlace, money, voices }, fallback: defaultWhen }, uuid));
        return;
      }
      const { taken, said } = fitsInMoment(chosen, p => Boolean(p.video), howFull(photos));
      if (said) toast(said);
      else if (taken.some(p => p.video) && !asksWhereFrom()) toast(CLIPS_STAY_HERE);
      if (taken.length) setPhotos(prev => [...prev, ...taken].slice(0, MAX_PHOTOS_PER_MOMENT));
    } catch (e) {
      toast(userMessage(e, 'Could not add photos'));
    } finally {
      setPicking(null);
    }
  };

  // Photos on their way into a saved moment: its tile says how far they are.
  const [adding, setAdding] = useState<{ entryId: string; text: string } | null>(null);
  const addPhotosToEntry = async (entryId: string) => {
    if (adding) return void toast('One moment: photos are still being added.');
    let stored = 0;
    let of = 0;
    try {
      const room = roomInMoment(howFullSaved(await listEntryMedia(entryId)));
      if (!room) return void toast(MOMENT_FULL);
      const say = (text: string) => setAdding({ entryId, text });
      const chosen = await goodClips(
        await pickPhotos(true, () => say('Adding photos…'), {
          videos: true,
          forMoment: true,
          limit: room,
          onWaiting: IPHONE_HANDS_OVER ? on => (on ? say('Waiting for your photos…') : setAdding(null)) : undefined,
          say: toast,
        }),
        toast
      );
      if (!chosen.length) return;
      // As it is now: another device or a second tap may have added to it meanwhile, or it may be gone.
      if (!(await getEntry(entryId))) return void toast('This moment was deleted.');
      const { taken, said } = fitsInMoment(chosen, p => Boolean(p.video), howFullSaved(await listEntryMedia(entryId)));
      if (said) toast(said);
      else if (taken.some(p => p.video) && !asksWhereFrom()) toast(CLIPS_STAY_HERE);
      of = taken.length;
      if (!of) return;
      const far = () => say(of > 1 ? `Adding ${Math.min(stored + 1, of)} of ${of}…` : 'Adding…');
      far();
      await attachPhotos(entryId, taken, n => {
        stored = n;
        far();
      });
      photosKept(taken);
    } catch (e) {
      toast(`${stored ? `${stored} of ${of} added. ` : ''}${userMessage(e, 'Could not add photos')}`);
    } finally {
      setAdding(null);
      // Also when a later one failed: those before it are in the moment.
      if (stored) {
        setMediaKey(k => k + 1);
        onChanged();
      }
    }
  };

  // A shortcut or widget asked for a new moment (cursor in the box) or a voice note (starts now).
  const handledStart = useRef(0);
  useEffect(() => {
    if (!startRequest || handledStart.current === startRequest.at) return;
    handledStart.current = startRequest.at;
    if (startRequest.kind === 'compose') setFocusSignal(startRequest.at);
    else if (!recording) void toggleVoiceRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startRequest]);

  const remove = (e: LocalEntry) =>
    Alert.alert('Delete this moment?', 'Photos and voice notes in it are deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteEntry(e.id);
          } catch (err) {
            toast(userMessage(err, 'Could not delete the moment. Try again.'));
            return;
          }
          setMediaKey(k => k + 1);
          await load();
          await datesAfterMoment(trip.id, e.id, null);
          onChanged();
        },
      },
    ]);

  // Newest first, grouped by calendar day with "Day n" relative to the trip start.
  // Oldest first, like reading a diary. Journeys group by "Day 1, Day 2…" from the start date (or the
  // first moment); the everyday journal groups by date. Each moment shows its own date and time.
  /** "Day 3", "Pre-trip", or the date in the everyday journal. */
  function labelFor(day: string) {
    const firstDay = times[0] ? toDayString(new Date(times[0])) : entries[0] ? toDayString(new Date(entries[0].recorded_at)) : null;
    const startDay = everyday ? null : trip.starts_on ?? firstDay;
    if (!startDay) return formatDay(day, { weekday: true, year: day.slice(0, 4) !== String(new Date().getFullYear()) });
    // The same names as the date pills: Day 1, Day 2… or Pre-trip / After trip.
    return tripDayLabel(day, startDay, trip.starts_on ? trip.ends_on : null, allDaysRef.current);
  }

  // Every day of the journey (not just the loaded ones), for the strip of Day 1, Day 2… to jump to.
  const allDays = useMemo(() => [...new Set(times.map(t => toDayString(new Date(t))))], [times]);
  const allDaysRef = useRef(allDays);
  allDaysRef.current = allDays;

  // Journeys group by Day 1, Day 2… with every moment before the trip under one "Pre-trip" (and
  // after it under one "After trip"); the everyday journal groups by date.
  const groups = useMemo(() => {
    const firstDay = times[0] ? toDayString(new Date(times[0])) : entries[0] ? toDayString(new Date(entries[0].recorded_at)) : null;
    const start = everyday ? null : trip.starts_on ?? firstDay;
    const end = trip.starts_on ? trip.ends_on : null;
    const byKey = new Map<string, { day: string; list: LocalEntry[] }>();
    for (const e of entries) {
      const day = toDayString(new Date(e.recorded_at));
      const key = dayBucket(day, start, end);
      const g = byKey.get(key) ?? { day, list: [] };
      if (day < g.day) g.day = day;
      g.list.push(e);
      byKey.set(key, g);
    }
    const out = [...byKey.entries()].map(([key, g]) => ({
      day: key,
      first: g.day,
      label: key === PRE_TRIP ? 'Pre-trip' : key === AFTER_TRIP ? 'After trip' : labelFor(key),
      list: newestFirst ? [...g.list].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)) : g.list,
    }));
    out.sort((a, b) => a.first.localeCompare(b.first));
    return newestFirst ? out.reverse() : out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, trip.starts_on, trip.ends_on, everyday, times, newestFirst]);

  // Null for a finished journey: it no longer grows, and none of its days is "Today".
  const today = trip.status === 'completed' ? null : toDayString(new Date());
  const pills = useMemo(
    () => (everyday ? [] : pillsInOrder(datePills(trip.starts_on, trip.ends_on, allDays, today), newestFirst, today, allDays)),
    [everyday, trip.starts_on, trip.ends_on, today, newestFirst, allDays]
  );
  // How many moments each date has: all of them, also the ones further down that aren't loaded yet.
  const perDate = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of times) {
      const day = toDayString(new Date(t));
      n.set(day, (n.get(day) ?? 0) + 1);
    }
    return n;
  }, [times]);
  const pickDay = (day: string | null) => {
    setDayFilter(day);
    setLimit(MOMENTS_PER_PAGE);
  };

  // The picked day has left the row (the last moment before the trip, or on a day still to come, was deleted or got
  // another date): back to all days, instead of an empty page that no pill explains.
  const pickedGone = !!dayFilter && times.length > 0 && !pills.some(p => p.day === dayFilter);
  useEffect(() => {
    if (pickedGone) setDayFilter(null);
  }, [pickedGone]);

  // Swipe the moments sideways to turn to the next day in the row (or back), like pages. The page slides out, the day
  // changes, the next one slides in, and its pill scrolls into view.
  const pillsRef = useRef<ScrollView>(null);
  const pillX = useRef<Record<string, number>>({});
  const slide = useRef(new Animated.Value(0)).current;
  const order = useMemo(() => [null, ...pills.map(p => p.day)], [pills]);
  const turn = useRef<(step: -1 | 1) => boolean>(() => false);
  turn.current = step => {
    const next = swipeDay(order, dayFilter, step);
    if (next === undefined) return false;
    Animated.timing(slide, { toValue: -step * 360, duration: 140, useNativeDriver: true }).start(() => {
      pickDay(next);
      slide.setValue(step * 360);
      Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
    });
    void Haptics.selectionAsync().catch(() => undefined);
    return true;
  };
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_e, g) => slide.setValue(g.dx * 0.6),
        onPanResponderRelease: (_e, g) => {
          const step = g.dx < -60 || g.vx < -0.5 ? 1 : g.dx > 60 || g.vx > 0.5 ? -1 : 0;
          if (!step || !turn.current(step as -1 | 1)) Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
        },
        onPanResponderTerminate: () => Animated.spring(slide, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [slide]
  );
  useEffect(() => {
    const x = dayFilter ? pillX.current[dayFilter] : 0;
    if (x != null) pillsRef.current?.scrollTo({ x: Math.max(0, x - 60), animated: true });
  }, [dayFilter, newestFirst]);

  const moneyByMoment = useMemo(() => totalsByMoment(expenses), [expenses]);
  const canEdit = canEditTrip(trip);
  const shownPlace: FoundPlace | HerePlace | null = typedPlace ?? autoHere;
  const shownHere = shownPlace && 'fixedAt' in shownPlace ? (shownPlace as HerePlace) : null;
  // A Trip Partner writes moments too, while the owner hasn't paused adding (or closed the finished trip).
  const partner = isPartnerTrip(trip);
  const [partnerOpen, setPartnerOpen] = useState(true);
  useEffect(() => {
    if (!partner) return;
    let alive = true;
    partnerCanAdd(trip.id).then(open => alive && setPartnerOpen(open));
    return () => {
      alive = false;
    };
    // The whole trip: the page reads it again after every backup, and a pause changes nothing in it.
  }, [partner, trip]);
  const canWrite = canAddMoments(trip) && (!partner || partnerOpen);
  // Written while adding was still open, but too late to go up: they wait here until the owner opens it again.
  const unsent = partner && !partnerOpen ? entries.filter(e => !e.author_id && e.sync_status === 'pending').length : 0;
  const moveUnsent = async () => {
    try {
      const moved = await withJournalLock(() => moveMyPendingMoments(trip.id, true));
      toast(moved === 1 ? 'Moved to your own journal.' : `${moved} moments moved to your own journal.`);
      onChanged();
    } catch (e) {
      toast(userMessage(e, 'Could not move them. Try again.'));
    }
  };
  // For the owner: what Trip Partners added that they haven't closed on this phone.
  const [newsSeen, setNewsSeen] = useState<Set<string> | null>(null);
  useEffect(() => {
    let live = true;
    setNewsSeen(null);
    if (partnerLine) void partnerNewsSeen(trip.id).then(seen => { if (live) setNewsSeen(seen); });
    return () => { live = false; };
  }, [trip.id, partnerLine]);
  const partnerNews = useMemo(() => {
    if (!partnerLine || !partnerIds?.length || !newsSeen) return null;
    const names: Record<string, string | undefined> = {};
    for (const id of partnerIds) names[id] = faces?.[id]?.name;
    return partnerNewsLine(entries, partnerIds, names, newsSeen);
  }, [partnerLine, partnerIds, entries, faces, newsSeen]);
  const closeNews = () => {
    if (!partnerNews) return;
    const ids = partnerNews.ids;
    setNewsSeen(prev => new Set([...(prev ?? []), ...ids]));
    void closePartnerNews(trip.id, ids);
  };
  const mentionable = useMemo(
    () => Object.values(crewNames).filter(n => n.startsWith('@')).map(n => n.slice(1)),
    [crewNames]
  );
  const symbol = currencySymbol(trip.currency || 'INR');

  return (
    <View>
      {partnerNews ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginBottom: 12, borderRadius: 16, backgroundColor: colors.primaryContainer }}>
          {faces?.[partnerNews.id] ? <PersonBadge face={faces[partnerNews.id]} size={28} /> : null}
          <Text style={{ flex: 1, fontWeight: '700', fontSize: 13.5, color: colors.onPrimaryContainer }}>{partnerNews.text}</Text>
          <IconButton
            icon="close"
            size={18}
            iconColor={colors.onPrimaryContainer}
            style={{ margin: -6 }}
            accessibilityLabel="Close this line"
            accessibilityHint="It comes back when a partner adds something new"
            hitSlop={8}
            onPress={closeNews}
          />
        </View>
      ) : null}
      {canWrite ? (
      <MomentComposer
        noMoney={partner}
        mentionable={mentionable}
        placeholder={everyday ? 'How was today? Little things count…' : 'What happened? Sights, people, feelings…'}
        text={text}
        onText={setText}
        mood={mood}
        onMood={setMood}
        photos={photos}
        onPhotos={setPhotos}
        focusSignal={focusSignal}
        onAddPhotos={addPhotosToDraft}
        money={money}
        onMoney={setMoney}
        place={shownPlace ? { ...shownPlace, verified: Boolean(shownHere?.verified && pinFitsMoment(shownHere.fixedAt, momentAt ?? new Date().toISOString())) } : null}
        onPlace={p => {
          setTypedPlace(p);
          // Taking the place off also drops the one added by itself, for this moment.
          if (!p) {
            forgetAutoPin();
            setAutoOff(true);
            if (autoLine === 'told') void setAutoPinTold();
          }
        }}
        onPlaceHere={addPlaceHere}
        autoPlace={autoLine === 'ask' ? { ask: true, onAllow: () => void allowAutoPlace(), onDecline: declineAutoPlace } : autoLine === 'told' && autoHere ? { ask: false, onLink: trip.visibility === 'link' } : null}
        placeBusy={placeBusy}
        currencySymbol={symbol}
        recording={recording}
        voiceCount={voices.length}
        onRemoveVoice={i => setVoices(prev => prev.filter((_, j) => j !== i))}
        voiceBusy={voiceBusy}
        voiceFull={voices.length >= MAX_VOICE_PER_MOMENT}
        onToggleVoice={toggleVoice}
        addingPhotos={addingPhotos}
        waitingForPhotos={waiting && !addingPhotos}
        savedPhotos={savedPhotos}
        photoTime={photoTime}
        onNoPhotoTime={() => setUsePhotoTime(false)}
        when={chosenWhen ?? (photoTime ? null : defaultWhen)}
        onWhen={everyday ? undefined : pickWhen}
        startsOn={everyday ? null : trip.starts_on}
        endsOn={everyday ? null : trip.ends_on}
        saving={saving}
        canSave={!recording && !addingPhotos && Boolean(text.trim() || photos.length || money || voices.length || typedPlace)}
        onSave={save}
      />
      ) : partner ? (
        <View>
          <Notice text={`Adding is closed for now. ${trip.owner_name || 'The owner'} paused it, or the trip finished more than 7 days ago. You can still read every moment.`} />
          {unsent ? (
            <Button mode="outlined" icon="book-arrow-right-outline" onPress={moveUnsent} style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
              {unsent === 1 ? 'Move the moment that waits to my journal' : `Move the ${unsent} moments that wait to my journal`}
            </Button>
          ) : null}
        </View>
      ) : (
        <Notice text="You're a member of this journey: you see every moment. An admin can make you an admin so you can add your own." />
      )}

      {/* Gallery photos taken during this journey, offered once it has started. */}
      {galleryAvailable && canEdit && !everyday && trip.starts_on && trip.starts_on <= toDayString(new Date()) ? (
        <TripGalleryCard trip={trip} onAdded={() => { setMediaKey(k => k + 1); void load(); onChanged(); }} />
      ) : null}

      {!groups.length && !(dayFilter && total) ? (
        <EmptyState
          compact
          icon="feather"
          title={everyday ? 'Your first page' : 'Your first moment'}
          body={everyday
            ? 'One line a day is enough. Only you can see this journal, and it works offline.'
            : canEdit
              ? 'Write a line, add a photo or record a voice note. It all works offline.'
              : 'Moments the crew adds will show up here.'}
        />
      ) : null}

      {/* Oldest first: the earlier days wait above. (Newest first: below, after the shown days.) */}
      {!newestFirst && groups.length > shownDays ? (
        <Button mode="outlined" onPress={() => setShownDays(n => n + DAYS_PER_PAGE)} style={{ alignSelf: 'center', marginBottom: 12 }}>
          Show earlier days ({groups.length - shownDays} more)
        </Button>
      ) : null}
      {groups.length || dayFilter ? (
        // One row above the moments, all of it from the left: the grid / list switch and the order, a fine line, then
        // the days in the order of the moments (tap, or swipe the moments sideways), which run off the edge of the screen.
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -16, marginBottom: 6 }}>
          <RowIcon icon={grid ? 'view-agenda-outline' : 'view-grid-outline'} label={grid ? 'Show moments as a list' : 'Show photos as a grid'} onPress={() => setGrid(g => !g)} />
          <Menu
            visible={sortOpen}
            onDismiss={() => setSortOpen(false)}
            anchor={<RowIcon icon="sort-variant" label={newestFirst ? 'Order: newest first' : 'Order: oldest first'} onPress={() => setSortOpen(true)} />}
          >
            <Menu.Item title="Newest first" leadingIcon={newestFirst ? 'check' : undefined} onPress={() => turnAround(true)} />
            <Menu.Item title="Oldest first" leadingIcon={newestFirst ? undefined : 'check'} onPress={() => turnAround(false)} />
          </Menu>
          {pills.length && allDays.length ? <View style={{ width: 1, height: 22, marginLeft: 6, backgroundColor: colors.outlineVariant }} /> : null}
          <View style={{ flex: 1, height: Math.max(44, pillRowHeight(fontScale) + 6), justifyContent: 'center' }}>
            {pills.length && allDays.length ? (
              // A fixed height keeps the sideways list from stretching inside the page on Android.
              <ScrollView ref={pillsRef} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, alignItems: 'center', paddingLeft: 10, paddingRight: 16 }} accessibilityRole="tablist" accessibilityLabel="Days of this journey. Swipe the moments sideways to change day">
                <Pill soft label="All days" selected={!dayFilter} onPress={() => pickDay(null)} />
                {pills.map(p => (
                  <View key={p.day} onLayout={e => (pillX.current[p.day] = e.nativeEvent.layout.x)}>
                    <Pill soft label={p.day === today ? 'Today' : p.label} spoken={p.day === today ? `Today, ${p.label}` : undefined} selected={dayFilter === p.day} onPress={() => pickDay(p.day)} />
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>
      ) : null}

      {grid ? <PhotoGrid tripId={trip.id} refreshKey={mediaKey} /> : null}
      <Animated.View style={{ transform: [{ translateX: slide }] }} {...(pills.length ? swipe.panHandlers : {})}>
      {(grid ? [] : newestFirst ? groups.slice(0, shownDays) : groups.slice(-shownDays)).map(g => (
        <View
          key={g.day}
          onLayout={e => {
            const y = e.nativeEvent.layout.y;
            dayY.current[g.day] = y;
            if (jumpTo === g.day) {
              setJumpTo(null);
              onJumpTo?.(y);
            }
          }}
        >
          {(() => {
            // Moments show only their time, so the day and date stand above them ("Day 2 · Mon 23 Nov"), with
            // how many there are. Pre-trip / After trip span several dates: a heading wherever the date changes
            // ("Pre-trip · Fri 20 Nov"). One day picked above: none (the row already says it).
            const dayOf = (e: LocalEntry) => toDayString(new Date(e.recorded_at));
            const multi = new Set(g.list.map(dayOf)).size > 1;
            const dateText = (d: string) => formatDay(d, { weekday: true, year: d.slice(0, 4) !== String(new Date().getFullYear()) }).replace(',', '');
            const headingText = (d: string) => (everyday ? dateText(d) : `${g.label} · ${dateText(d)}`);
            return (
              <>
                {g.list.map((e, i) => {
                  const d = dayOf(e);
                  const firstOfDate = i === 0 || dayOf(g.list[i - 1]) !== d;
                  const showHeading = firstOfDate && (multi || (i === 0 && !dayFilter));
                  return (
                    <Fragment key={e.id}>
                      {showHeading ? <DayHeading label={headingText(d)} count={everyday ? g.list.length : perDate.get(d) ?? g.list.length} /> : null}
                      <MomentTile
                        entry={e}
                        money={moneyByMoment.get(e.id)}
                        currencySymbol={symbol}
                        mediaKey={mediaKey}
                        busyWith={adding?.entryId === e.id ? adding.text : undefined}
                        canShare={social && !e.author_id}
                        canEdit={partner ? !e.author_id : canEdit && !(e.author_id && canTakeOut?.(e.author_id))}
                        author={e.author_id ? crewNames[e.author_id] ?? (canTakeOut || partner ? 'Trip Partner' : 'Crew') : isSharedTrip(trip) ? 'You' : undefined}
                        face={faces && isSharedTrip(trip) ? (e.author_id ? faces[e.author_id] : myId ? faces[myId] : undefined) : undefined}
                        onTakeOut={onTakeOut && e.author_id && canTakeOut?.(e.author_id) ? () => onTakeOut(e.id) : undefined}
                        tripId={trip.id}
                        onChanged={onChanged}
                        onAddPhotos={() => addPhotosToEntry(e.id)}
                        onDelete={() => remove(e)}
                      />
                    </Fragment>
                  );
                })}
              </>
            );
          })()}
        </View>
      ))}
      {dayFilter && !grid && !entries.length ? (
        <Text style={{ color: colors.muted, textAlign: 'center', paddingVertical: 28 }}>Nothing written this day yet.</Text>
      ) : null}
      {newestFirst && !grid && groups.length > shownDays ? (
        <Button mode="outlined" onPress={() => setShownDays(n => n + DAYS_PER_PAGE)} style={{ alignSelf: 'center', marginTop: 4, marginBottom: 12 }}>
          Show earlier days ({groups.length - shownDays} more)
        </Button>
      ) : null}
      </Animated.View>
      {hasMore && !grid ? (
        <View style={{ alignItems: 'center', paddingVertical: 16 }}>
          {loadingMore ? (
            <ActivityIndicator color={colors.primary} accessibilityLabel="Loading more moments" />
          ) : (
            <Button mode="text" onPress={loadMore}>
              Show more moments ({total - entries.length})
            </Button>
          )}
        </View>
      ) : null}
    </View>
  );
}
