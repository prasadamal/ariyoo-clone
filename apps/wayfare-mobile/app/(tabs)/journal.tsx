import AsyncStorage from '@react-native-async-storage/async-storage';
import { track } from '../../src/lib/telemetry';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  TextInput as NativeInput,
  View,
} from 'react-native';
import { ActivityIndicator, Button, IconButton, Text } from 'react-native-paper';
import { Menu } from '../../src/ui/Menu';
import { TextInput } from '../../src/ui/TextInput';
import { KeyboardAvoidingView, useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MomentPhotos } from '../../src/components/MomentPhotos';
import { MOODS } from '../../src/components/MoodChips';
import { blockAt, canMovePhoto, diaryBlocks, insertPhotos, movePhoto, photoIds, removePhotoLine, replaceBlockText, toPageSelection } from '../../src/features/diary/diaryBlocks';
import { DiaryPhoto, diaryPhotoHeight, useEntryPhotos } from '../../src/features/diary/DiaryPhoto';
import { useSync } from '../../src/context/SyncContext';
import { useToast } from '../../src/context/ToastContext';
import { DIARY_LINE_HEIGHT, DIARY_THEMES, diaryTheme, type DiaryTheme, type DiaryThemeId } from '../../src/features/diary/diaryThemes';
import { dayOf, diarySheets, linesToTap, pageIndexFor, swipeOutcome, todayPageKey, type DiarySheet } from '../../src/features/diary/diaryPages';
import { IPHONE_HANDS_OVER, pickPhotos } from '../../src/features/trip/photoPicker';
import { keepPhotos, photosKept } from '../../src/features/trip/storeMoment';
import { MAX_PHOTOS_PER_MOMENT, MAX_PHOTOS_PER_PAGE } from '../../src/lib/shareInRules';
import { MoodCalendar } from '../../src/features/diary/MoodCalendar';
import { writingStreak } from '../../src/features/diary/moodCalendarRules';
import { ensureEverydayTrip } from '../../src/lib/everyday';
import { formatDay } from '../../src/lib/format';
import { uuid } from '../../src/lib/id';
import { deleteEntry, deleteEntryMedia, listAllEntries, listEntries, listEntryMedia, updateTrip, upsertEntry, upsertEntryMedia, type LocalEntry, type LocalTrip } from '../../src/lib/localDb';
import { capitalizeWords } from '../../src/lib/names';
import { parseRich, RICH_COLORS, stripRich, toggleLine, toggleWrap, type RichColor, type RichLine, type Selection } from '../../src/lib/richText';
import { useAppTheme } from '../../src/theme';
import { Icon } from '../../src/ui/Icon';
import { Sheet } from '../../src/ui/Sheet';
import { userMessage } from '../../src/lib/userMessage';
import { usePageDimensions } from '../../src/lib/pageWidth';

const THEME_KEY = 'wayfare_diary_theme_v1';
const SAVE_DELAY_MS = 700;

const longDate = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Faint ruled lines behind the writing, like a paper diary (themes without lines skip this). */
function Rules({ theme, height }: { theme: DiaryTheme; height: number }) {
  if (!theme.rule && !theme.margin) return null;
  const count = Math.ceil(height / DIARY_LINE_HEIGHT) + 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height }}>
      {theme.rule
        ? Array.from({ length: count }, (_, i) => (
            <View key={i} style={{ position: 'absolute', left: 0, right: 0, top: 8 + (i + 1) * DIARY_LINE_HEIGHT, height: 1, backgroundColor: theme.rule! }} />
          ))
        : null}
      {theme.margin ? <View style={{ position: 'absolute', top: 0, bottom: 0, left: 34, width: 1.5, backgroundColor: theme.margin }} /> : null}
    </View>
  );
}

/** Formatted diary text. In the editor the marks stay (faint and tiny) so typing never loses them. */
function RichText({ lines, theme, editing }: { lines: RichLine[]; theme: DiaryTheme; editing: boolean }) {
  return (
    <>
      {lines.map((line, li) => {
        const size = line.kind === 'h1' ? 26 : line.kind === 'h2' ? 21 : 18;
        const weight = line.kind === 'p' ? undefined : ('800' as const);
        return (
          <Text key={li} style={{ fontSize: size, fontWeight: weight }}>
            {li ? '\n' : ''}
            {editing && line.prefix ? <Text style={{ fontSize: 10, color: theme.faint }}>{line.prefix}</Text> : null}
            {line.spans.map((sp, si) =>
              sp.marker ? (
                editing ? (
                  <Text key={si} style={{ fontSize: 9, color: theme.faint }}>
                    {sp.text}
                  </Text>
                ) : null
              ) : (
                <Text
                  key={si}
                  style={{
                    fontWeight: sp.bold || weight ? '800' : undefined,
                    textDecorationLine: sp.underline ? 'underline' : 'none',
                    color: sp.color ? RICH_COLORS[sp.color] : theme.ink,
                  }}
                >
                  {sp.text}
                </Text>
              )
            )}
          </Text>
        );
      })}
    </>
  );
}

/** A gentle question on a blank page, different each day. */
const PROMPTS = [
  'Dear diary…',
  'What made today different?',
  'One thing you want to remember from today…',
  'Who did you meet today?',
  'What surprised you today?',
  'Where did your mind wander today?',
  'A small thing that made you smile…',
];
const promptFor = (day: string, page: number) => PROMPTS[(Number(day.replace(/-/g, '')) + page) % PROMPTS.length];
const wordCount = (t: string) => {
  const words = stripRich(t).trim();
  return words ? words.split(/\s+/).length : 0;
};
const moodEmoji = (mood: string | null | undefined) => (mood ? mood.split(' ')[0] : '');
const isBlankBody = (b: string | null | undefined) => !b || b === '📷';

/** Something written on an earlier day (read only): its words with its photos where they were added. */
function DiaryReadEntry({ entry, theme, padLeft, photoWidth, time }: { entry: LocalEntry; theme: DiaryTheme; padLeft: number; photoWidth: number; time: string | null }) {
  const photos = useEntryPhotos(entry.id);
  const body = entry.body && entry.body !== '📷' && entry.body !== '🎙 Voice note' ? entry.body : '';
  const blocks = body ? diaryBlocks(body) : [];
  return (
    <View>
      {time ? <Text style={{ color: theme.faint, fontFamily: theme.font, fontSize: 13, paddingLeft: padLeft, marginTop: 6 }}>{time}</Text> : null}
      {blocks.map((b, i) =>
        b.kind === 'photo' ? (
          <DiaryPhoto key={`p-${b.id}-${i}`} uri={photos[b.id]} width={photoWidth} padLeft={padLeft} theme={theme} first={i === 0} />
        ) : b.lead ? null : (
          <Text key={i} style={{ color: theme.ink, fontFamily: theme.font, fontSize: 18, lineHeight: DIARY_LINE_HEIGHT, paddingTop: i === 0 ? 10 : 0, paddingLeft: padLeft, paddingRight: 20 }}>
            <RichText lines={parseRich(b.text)} theme={theme} editing={false} />
          </Text>
        )
      )}
      {/* Photos added before they could sit in the writing: under it, as before. */}
      <MomentPhotos entryId={entry.id} canEdit={false} exclude={photoIds(body)} />
    </View>
  );
}

/**
 * The diary: one page per day. Today's page saves as you type; swipe right for earlier days (read
 * only: the past stays as you wrote it) and left to come back to today; there are no future pages.
 * The calendar jumps to any date; the palette switches to the next paper (lavender by default).
 */
export default function DiaryScreen() {
  const { colors, dark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = usePageDimensions();
  const toast = useToast();
  const { refreshPending } = useSync();
  const [trip, setTrip] = useState<LocalTrip | null>(null);
  const [failed, setFailed] = useState(false);
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const [today, setToday] = useState(dayOf(new Date()));
  const todayRef = useRef(today);
  todayRef.current = today;
  // The paper you picked; until you pick one, Lavender (Night when the phone is in dark mode).
  const [themeId, setThemeId] = useState<DiaryThemeId>(dark ? 'night' : 'lavender');
  const [formatOpen, setFormatOpen] = useState(false);
  // Which day is open: 0 is today, then earlier written days.
  const [page, setPage] = useState(0);
  // The streak and "swipe for other days" show for a few seconds after opening, or until you swipe.
  const [hint, setHint] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setHint(true);
      const t = setTimeout(() => setHint(false), 3500);
      return () => clearTimeout(t);
    }, [])
  );
  useEffect(() => {
    if (page !== 0) setHint(false);
  }, [page]);
  const pageRef = useRef(0);
  pageRef.current = page;
  const slide = useRef(new Animated.Value(0)).current;
  // Height of the writing so far, so a tap on an empty line below it can move the pen there.
  const contentHeight = useRef(0);
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mediaKey, setMediaKey] = useState(0);
  // The day's overall mood, per page of today (the smiley under the page).
  const [moods, setMoods] = useState<Record<string, string | null>>({});
  const [moodOpen, setMoodOpen] = useState(false);
  const theme = diaryTheme(themeId);

  // Today's page (one per day), what's typed on it, and the entry it writes to.
  const [todayKeys, setTodayKeys] = useState<string[]>(['new-0']);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const entryByKey = useRef<Record<string, LocalEntry | null>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const dirty = useRef(new Set<string>());
  const latestDrafts = useRef(drafts);
  latestDrafts.current = drafts;
  // Formatting: the selection on the page being edited; a bump re-reads the text after a toolbar edit.
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const [editorKey, setEditorKey] = useState(0);
  const [forcedSelection, setForcedSelection] = useState<Selection | undefined>(undefined);
  // The page is a column of text boxes with photos between them: the box being written in, and
  // whether a cursor was placed at all (no cursor yet: a new photo goes at the end of the page).
  const focusedBlock = useRef<number | null>(null);
  const cursorKnown = useRef(false);

  const open = useCallback(async () => {
    setFailed(false);
    try {
      const now = dayOf(new Date());
      // A new day: words still waiting to be saved belong to the day they were written on. Kept open, that
      // page was headed "today" and everything written on it next went into yesterday's.
      if (now !== todayRef.current) {
        for (const key of [...dirty.current]) {
          clearTimeout(timers.current[key]);
          await saveRef.current(key, latestDrafts.current[key] ?? '');
        }
      }
      const t = await ensureEverydayTrip();
      setTrip(t);
      setName(t.title);
      const all = await listEntries(t.id);
      setEntries(all);
      if (!dirty.current.size) {
        setToday(now);
        const mine = all.filter(e => !e.author_id);
        const keys = [todayPageKey(mine, now)];
        const byId = new Map(mine.map(e => [e.id, e]));
        entryByKey.current = Object.fromEntries(keys.map(k => [k, byId.get(k) ?? null]));
        setTodayKeys(keys);
        setDrafts(Object.fromEntries(keys.map(k => [k, isBlankBody(byId.get(k)?.body) ? '' : byId.get(k)!.body ?? ''])));
        setMoods(Object.fromEntries(keys.map(k => [k, byId.get(k)?.mood ?? null])));
        cursorKnown.current = false;
      }
    } catch {
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      open();
    }, [open])
  );

  // Left open overnight: coming back to the app on a new day opens the new day's page (a focus
  // doesn't happen when the app only returns from the background, so the old page kept "Today").
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && dayOf(new Date()) !== todayRef.current) void open();
    });
    return () => sub.remove();
  }, [open]);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then(v => v && setThemeId(diaryTheme(v).id))
      .catch(() => undefined);
  }, []);

  /** Writes one of today's pages: creates its entry on the first words, removes it when emptied. */
  const writePage = useCallback(
    async (key: string, body: string) => {
      if (!trip) return;
      const now = new Date().toISOString();
      const current = entryByKey.current[key] ?? null;
      if (current) {
        const hasPhotos = (await listEntryMedia(current.id)).length > 0;
        // A page with only the day's mood stays (the mood is the day's entry in the calendar).
        if (!body.trim() && !hasPhotos && !current.mood) {
          await deleteEntry(current.id);
          entryByKey.current[key] = null;
        } else {
          const next = { ...current, body: body || (hasPhotos ? '📷' : ''), sync_status: 'pending', updated_at: now };
          await upsertEntry(next);
          entryByKey.current[key] = next;
        }
      } else if (body.trim()) {
        const created: LocalEntry = {
          id: uuid(),
          trip_id: trip.id,
          recorded_at: now,
          body,
          mood: null,
          place_name: null,
          weather: null,
          latitude: null,
          longitude: null,
          altitude_m: null,
          sync_status: 'pending',
          updated_at: now,
        };
        await upsertEntry(created);
        entryByKey.current[key] = created;
        void track('diary_written');
      }
    },
    [trip]
  );

  // Saves for one page run one after another (never two creating the same page twice). A page stays
  // "unsaved" until its write succeeds, so reopening the diary never replaces words that didn't save;
  // a failed write says so and tries again.
  const chains = useRef<Record<string, Promise<void>>>({});
  const mounted = useRef(true);
  const warned = useRef(false);
  const saveRef = useRef<(key: string, body: string) => Promise<void>>(async () => undefined);
  const save = useCallback(
    (key: string, body: string) => {
      const run = (chains.current[key] ?? Promise.resolve()).then(async () => {
        if (!trip) return;
        try {
          await writePage(key, body);
          // Words typed while this was saving stay unsaved for their own save.
          if ((latestDrafts.current[key] ?? '') === body) dirty.current.delete(key);
          warned.current = false;
          refreshPending();
        } catch {
          if (!warned.current) toast('Couldn\u2019t save this page yet. Your words are still here; trying again.');
          warned.current = true;
          if (!mounted.current) return;
          if (timers.current[key]) clearTimeout(timers.current[key]);
          timers.current[key] = setTimeout(() => void saveRef.current(key, latestDrafts.current[key] ?? body), 3000);
        }
      });
      chains.current[key] = run;
      return run;
    },
    [trip, writePage, refreshPending, toast]
  );
  saveRef.current = save;

  const onText = (key: string, t: string) => {
    // Kept current at once: two quick keystrokes in different boxes must both land.
    latestDrafts.current = { ...latestDrafts.current, [key]: t };
    setDrafts(d => ({ ...d, [key]: t }));
    dirty.current.add(key);
    if (timers.current[key]) clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => save(key, t), SAVE_DELAY_MS);
  };

  const setText = (key: string, t: string) => onText(key, t);
  /** Typing in one of the page's text boxes (between photos). */
  const onBlockText = (key: string, index: number, t: string) => {
    const body = latestDrafts.current[key] ?? '';
    const block = diaryBlocks(body)[index];
    if (block?.kind !== 'text') return;
    onText(key, replaceBlockText(body, block, t));
  };

  // Never lose the last words: save every unsaved page when leaving the screen.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const t of Object.values(timers.current)) clearTimeout(t);
      for (const key of dirty.current) void save(key, latestDrafts.current[key] ?? '');
    };
  }, [save]);

  const sheets = useMemo(() => diarySheets(entries, today, todayKeys), [entries, today, todayKeys]);
  // Moods from every moment you wrote (journeys too), for the calendar; the diary's own writing streak.
  const [moodEntries, setMoodEntries] = useState<LocalEntry[]>([]);
  useEffect(() => {
    if (pickerOpen) listAllEntries().then(all => setMoodEntries(all.filter(e => !e.author_id))).catch(() => setMoodEntries(entries));
  }, [pickerOpen, entries]);
  const streak = useMemo(() => writingStreak(entries.filter(e => !e.author_id), today), [entries, today]);
  const active = sheets[page] ?? sheets[0];
  const activeKey = active?.editable ? active.key : null;

  // Anything else written today before days had one page (older app versions): shown under today's page.
  const todayExtras = useMemo(
    () => entries.filter(e => !e.author_id && dayOf(e.recorded_at) === today && !todayKeys.includes(e.id)),
    [entries, today, todayKeys]
  );

  /** Photos go on the line after the one you're writing, and the cursor waits on the line under them. */
  const [addingPhotos, setAddingPhotos] = useState<string | null>(null);
  const addPhoto = async () => {
    if (!trip || !activeKey || addingPhotos) return;
    const key = activeKey;
    const at = cursorKnown.current ? selection.current.end : null;
    const room = MAX_PHOTOS_PER_PAGE - photoIds(latestDrafts.current[key] ?? '').length;
    if (room <= 0) return void toast(`A page holds up to ${MAX_PHOTOS_PER_PAGE} photos.`);
    try {
      const picked = await pickPhotos(true, () => setAddingPhotos('Adding photos'), {
        forMoment: true,
        limit: Math.min(room, MAX_PHOTOS_PER_MOMENT),
        onWaiting: IPHONE_HANDS_OVER ? on => setAddingPhotos(on ? 'Waiting for your photos' : null) : undefined,
        say: toast,
      });
      if (!picked.length) return;
      // A save that is creating this page's entry finishes first (never two entries for one page).
      await chains.current[key];
      // A photo needs the page's entry to exist.
      if (!entryByKey.current[key]) {
        const now = new Date().toISOString();
        const created: LocalEntry = { id: uuid(), trip_id: trip.id, recorded_at: now, body: latestDrafts.current[key] || '📷', mood: moods[key] ?? null, place_name: null, weather: null, latitude: null, longitude: null, altitude_m: null, sync_status: 'pending', updated_at: now };
        entryByKey.current[key] = created;
        await upsertEntry(created);
      }
      const entry = entryByKey.current[key]!;
      const added: string[] = [];
      try {
        await keepPhotos(picked, uuid, async file => {
          await upsertEntryMedia({ ...file, trip_id: trip.id, entry_id: entry.id, storage_path: null, updated_at: new Date().toISOString() });
          added.push(file.id);
          if (picked.length > 1) setAddingPhotos(`Adding photos, ${added.length} of ${picked.length} done`);
        });
      } finally {
        // The photos that were saved go into the writing, even if a later one failed.
        if (added.length) {
          const body = latestDrafts.current[key] ?? '';
          const r = insertPhotos(body, at ?? body.length, added);
          applyEdit(key, r.text, { start: r.cursor, end: r.cursor });
          void save(key, r.text);
          photosKept(picked.slice(0, added.length));
          setMediaKey(k => k + 1);
          refreshPending();
        }
      }
    } catch (e) {
      toast(userMessage(e, 'Could not add the photo'));
    } finally {
      setAddingPhotos(null);
    }
  };

  /** One of the page's photos a line up or down (the writing stays as it is). */
  const shiftPhoto = (key: string, id: string, dir: -1 | 1) => {
    const body = latestDrafts.current[key] ?? '';
    const next = movePhoto(body, id, dir);
    if (next === body) return;
    // The boxes redraw: none of them is being written in until you tap one.
    cursorKnown.current = false;
    focusedBlock.current = null;
    setText(key, next);
    setEditorKey(k => k + 1);
  };

  /** Takes a photo off the page, and deletes it. */
  const removePhoto = (key: string, id: string) =>
    Alert.alert('Remove photo?', 'It will be removed from this page on all your devices.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          // The photo first: if it can't be deleted, the page stays as it was.
          try {
            await deleteEntryMedia(id);
          } catch {
            toast('Could not remove the photo. Try again.');
            return;
          }
          cursorKnown.current = false;
          focusedBlock.current = null;
          setText(key, removePhotoLine(latestDrafts.current[key] ?? '', id));
          setEditorKey(k => k + 1);
          setMediaKey(k => k + 1);
          refreshPending();
        },
      },
    ]);

  /** The day's overall mood (the smiley under the page); saved right away, after any save of this page. */
  const setPageMood = (mood: string) => {
    if (!trip || !activeKey) return;
    const key = activeKey;
    const value = mood || null;
    setMoods(m => ({ ...m, [key]: value }));
    const run = (chains.current[key] ?? Promise.resolve())
      .then(async () => {
        const now = new Date().toISOString();
        const current = entryByKey.current[key] ?? null;
        if (current) {
          const hasWords = Boolean((latestDrafts.current[key] ?? current.body ?? '').trim());
          const hasPhotos = !hasWords && (await listEntryMedia(current.id)).length > 0;
          if (!value && !hasWords && !hasPhotos) {
            await deleteEntry(current.id);
            entryByKey.current[key] = null;
          } else {
            const next = { ...current, mood: value, sync_status: 'pending', updated_at: now };
            entryByKey.current[key] = next;
            await upsertEntry(next);
          }
        } else if (value) {
          const created: LocalEntry = { id: uuid(), trip_id: trip.id, recorded_at: now, body: '', mood: value, place_name: null, weather: null, latitude: null, longitude: null, altitude_m: null, sync_status: 'pending', updated_at: now };
          entryByKey.current[key] = created;
          await upsertEntry(created);
          void track('diary_written');
        }
        refreshPending();
      })
      .catch(() => toast('Couldn\u2019t save the mood. Try again.'));
    chains.current[key] = run;
  };

  // Days that can be jumped to (today first), and the first sheet of each.
  const days = useMemo(() => [...new Set(sheets.map(s => s.day))].map(day => ({ day })), [sheets]);
  const goTo = (day: string) => {
    const { index, exact } = pageIndexFor(days, day);
    const sheetIndex = Math.max(0, sheets.findIndex(s => s.day === days[index].day));
    slide.setValue(0);
    setPage(sheetIndex);
    setFormatOpen(false);
    if (!exact) toast(`Nothing written on ${formatDay(day)} — showing ${index === 0 ? 'today' : formatDay(days[index].day)}`);
  };

  // Search and "On this day" open the diary on the day they found: once, then the pages are yours to turn.
  const { day: askedDay } = useLocalSearchParams<{ day?: string }>();
  useEffect(() => {
    if (!askedDay || !trip) return;
    goTo(askedDay);
    router.setParams({ day: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedDay, trip]);

  const openPicker = () => setPickerOpen(true);

  // The paper picker: a page of each paper, by name.
  const [paperOpen, setPaperOpen] = useState(false);
  const pickTheme = (id: DiaryThemeId) => {
    setThemeId(id);
    setPaperOpen(false);
    AsyncStorage.setItem(THEME_KEY, id).catch(() => undefined);
  };

  const applyEdit = (key: string, nextText: string, sel: Selection) => {
    onText(key, nextText);
    selection.current = sel;
    cursorKnown.current = true;
    focusedBlock.current = blockAt(diaryBlocks(nextText), sel.start)?.index ?? null;
    setForcedSelection(sel);
    setEditorKey(k => k + 1);
  };
  const wrap = (open_: string, close: string) => {
    if (!activeKey) return;
    const r = toggleWrap(drafts[activeKey] ?? '', selection.current, open_, close);
    if (!r) {
      toast('Select some words first');
      return;
    }
    applyEdit(activeKey, r.text, r.selection);
  };
  const heading = (kind: 'h1' | 'h2') => {
    if (!activeKey) return;
    const r = toggleLine(drafts[activeKey] ?? '', selection.current.start, kind);
    applyEdit(activeKey, r.text, { start: r.cursor, end: r.cursor });
  };
  const colorize = (c: RichColor) => wrap(`{${c}}`, '{/}');

  const saveName = async () => {
    setEditingName(false);
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!trip || !clean || clean === trip.title) {
      setName(trip?.title ?? '');
      return;
    }
    try {
      const next = await updateTrip(trip.id, { title: clean });
      if (next) setTrip(next);
      refreshPending();
    } catch (e) {
      setName(trip.title);
      toast(userMessage(e, 'Could not rename your diary. Try again.'));
    }
  };

  // Room for the floating tab bar (its height plus the phone's own bottom inset).
  // While typing, the keyboard covers the tab bar, so the page reaches down to the keyboard.
  const keyboardUp = useKeyboardState(k => k.isVisible);
  const tabBarRoom = keyboardUp ? 8 : 80 + Math.max(insets.bottom, 10);

  /** Slide to the next day in a direction, then bring the new page in from the other side. */
  const turn = (dir: 'older' | 'newer') => {
    const out = dir === 'older' ? width : -width;
    Animated.timing(slide, { toValue: out, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start(() => {
      setPage(p => (dir === 'older' ? p + 1 : p - 1));
      setFormatOpen(false);
      slide.setValue(-out);
      Animated.timing(slide, { toValue: 0, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
    });
  };
  const sheetCount = useRef(1);
  sheetCount.current = sheets.length;
  // Sideways drags turn the day; anything else (scrolling, selecting words) is left to the page.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderMove: (_, g) => {
          const atEnd = (g.dx > 0 && pageRef.current >= sheetCount.current - 1) || (g.dx < 0 && pageRef.current === 0);
          slide.setValue(atEnd ? g.dx * 0.25 : g.dx);
        },
        onPanResponderRelease: (_, g) => {
          const outcome = swipeOutcome(g.dx, g.dy, pageRef.current, sheetCount.current);
          if (outcome === 'stay') Animated.spring(slide, { toValue: 0, useNativeDriver: Platform.OS !== 'web', bounciness: 4 }).start();
          else turn(outcome);
        },
        // Once a drag is clearly sideways it stays a swipe: the page's own scroll view must not take
        // it over half-way (that cancelled the swipe and snapped the page back).
        onPanResponderTerminationRequest: () => false,
        onPanResponderTerminate: () => Animated.spring(slide, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start(),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width]
  );

  /** "Write anywhere": a tap on an empty line below the writing adds lines so the pen lands there. */
  const tapToLine = (key: string, y: number) => {
    const add = linesToTap(y, contentHeight.current, DIARY_LINE_HEIGHT);
    if (!add) return;
    const next = (latestDrafts.current[key] ?? '') + '\n'.repeat(add);
    onText(key, next);
    cursorKnown.current = true;
    selection.current = { start: next.length, end: next.length };
    setForcedSelection({ start: next.length, end: next.length });
  };

  // Today's page photos (shown inside the writing, where they were added).
  const activeEntryId = activeKey ? entryByKey.current[activeKey]?.id ?? null : null;
  const pagePhotos = useEntryPhotos(activeEntryId, mediaKey);

  if (failed) {
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: insets.top + 40, backgroundColor: colors.background }}>
        <Text variant="titleMedium">Your diary could not be opened.</Text>
        <Text style={{ color: colors.muted, marginTop: 6 }}>Nothing was lost. Please try again.</Text>
        <Button mode="contained" onPress={open} style={{ marginTop: 16, alignSelf: 'flex-start' }}>
          Try again
        </Button>
      </View>
    );
  }
  if (!trip) return <ActivityIndicator style={{ marginTop: insets.top + 60 }} accessibilityLabel="Opening your diary" />;

  const padLeft = theme.margin ? 46 : 20;
  // A photo spans the writing's width: the screen less the page's sides and the writing's margins.
  const photoWidth = Math.max(120, width - 34 - padLeft - 20);
  const photoHeight = diaryPhotoHeight(photoWidth);

  /** The top of a sheet: the day's number large, the weekday and month, and the page. */
  const sheetHeader = (item: DiarySheet<LocalEntry>) => {
    const d = new Date(`${item.day}T12:00:00`);
    // An earlier day's mood beside its date (today's shows on the smiley button under the page).
    const mood = item.editable ? null : item.entries.find(e => e.mood)?.mood;
    return (
      <View style={{ paddingTop: 14, paddingRight: 16, paddingLeft: padLeft, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ color: theme.ink, fontFamily: theme.font, fontSize: 34, fontWeight: '800', lineHeight: 38 }}>{d.getDate()}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.ink, fontFamily: theme.font, fontSize: 15, fontWeight: '700' }}>{d.toLocaleDateString('en-IN', { weekday: 'long' })}</Text>
          <Text style={{ color: theme.faint, fontFamily: theme.font, fontSize: 13 }}>{d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</Text>
        </View>
        {mood ? (
          <Text style={{ fontSize: 26 }} accessibilityLabel={`Mood of the day: ${mood}`}>
            {moodEmoji(mood)}
          </Text>
        ) : null}
        {item.editable ? null : <Icon name="lock-outline" size={16} color={theme.faint} />}
      </View>
    );
  };

  const renderPage = (item: DiarySheet<LocalEntry>) => {
    const text = drafts[item.key] ?? '';
    const isActive = item.key === activeKey;
    const entryId = item.editable ? entryByKey.current[item.key]?.id ?? null : null;
    const blocks = diaryBlocks(text);
    const placed = photoIds(text);
    const forcedAt = isActive && forcedSelection ? blockAt(blocks, forcedSelection.start) : null;
    const pageMood = item.editable ? moods[item.key] ?? null : null;
    return (
      <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: tabBarRoom }}>
        <View style={{ flex: 1, borderRadius: 22, backgroundColor: theme.paper, overflow: 'hidden', borderWidth: theme.dark ? 0 : 1, borderColor: '#00000010' }}>
          {sheetHeader(item)}
          <View style={{ height: 1, backgroundColor: theme.rule ?? '#00000012', marginTop: 10, marginLeft: padLeft, marginRight: 16 }} />
          {item.editable ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
              <View style={{ flex: 1, minHeight: 400 }}>
                <Rules theme={theme} height={2400 + placed.length * photoHeight} />
                {/* The writing, with each photo on its own line where it was added. */}
                {blocks.map((b, i) => {
                  if (b.kind === 'photo') {
                    return (
                      <DiaryPhoto
                        key={`p-${b.id}-${i}`}
                        uri={pagePhotos[b.id]}
                        width={photoWidth}
                        padLeft={padLeft}
                        theme={theme}
                        first={i === 0}
                        onUp={canMovePhoto(text, b.id, -1) ? () => shiftPhoto(item.key, b.id, -1) : null}
                        onDown={canMovePhoto(text, b.id, 1) ? () => shiftPhoto(item.key, b.id, 1) : null}
                        onRemove={() => removePhoto(item.key, b.id)}
                      />
                    );
                  }
                  const last = i === blocks.length - 1;
                  const forced = forcedAt?.index === i && forcedSelection ? { start: forcedAt.selection.start, end: forcedAt.selection.start + Math.max(0, forcedSelection.end - forcedSelection.start) } : undefined;
                  return (
                    <NativeInput
                      key={`${item.key}-${i}-${isActive ? editorKey : 0}`}
                      // Phones show the formatting while you type; the web preview edits plain text.
                      {...(Platform.OS === 'web' ? { value: b.text } : {})}
                      onChangeText={t => onBlockText(item.key, i, t)}
                      onFocus={() => (focusedBlock.current = i)}
                      onSelectionChange={e => {
                        // Only the box being written in moves the cursor (others report theirs as they redraw).
                        if (focusedBlock.current !== i) return;
                        const current = diaryBlocks(latestDrafts.current[item.key] ?? '')[i];
                        if (current?.kind !== 'text') return;
                        selection.current = toPageSelection(current, e.nativeEvent.selection);
                        cursorKnown.current = true;
                        if (forcedSelection) setForcedSelection(undefined);
                      }}
                      onContentSizeChange={last ? e => (contentHeight.current = e.nativeEvent.contentSize.height) : undefined}
                      onPressIn={e => {
                        focusedBlock.current = i;
                        if (last) tapToLine(item.key, e.nativeEvent.locationY);
                      }}
                      selection={forced}
                      autoFocus={Boolean(forced)}
                      multiline
                      scrollEnabled={last}
                      placeholder={i === 0 && !text ? promptFor(item.day, 1) : undefined}
                      placeholderTextColor={theme.faint}
                      textAlignVertical="top"
                      accessibilityLabel="Today's diary page"
                      style={{
                        ...(last ? { flex: 1, minHeight: blocks.length === 1 ? 400 : DIARY_LINE_HEIGHT * 4 } : null),
                        // Phones grow a box with its writing; the web preview needs its height.
                        ...(Platform.OS === 'web' && !last ? { height: b.text.split('\n').length * DIARY_LINE_HEIGHT + (i === 0 ? 10 : 0) } : null),
                        color: theme.ink,
                        fontFamily: theme.font,
                        fontSize: 18,
                        lineHeight: DIARY_LINE_HEIGHT,
                        paddingTop: i === 0 ? 10 : 0,
                        paddingBottom: last ? 24 : 0,
                        paddingLeft: padLeft,
                        paddingRight: 20,
                        ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
                      }}
                    >
                      {Platform.OS === 'web' ? null : <RichText lines={parseRich(b.text)} theme={theme} editing />}
                    </NativeInput>
                  );
                })}
              </View>
              {/* Photos added before they could sit in the writing stay under it. */}
              {entryId ? (
                <View style={{ paddingBottom: 16 }}>
                  <MomentPhotos entryId={entryId} refreshKey={mediaKey} onChanged={() => setMediaKey(k => k + 1)} exclude={placed} />
                </View>
              ) : null}
              {/* Older app versions could add more pages today: they stay readable below. */}
              {todayExtras.map(e => (
                <View key={e.id} style={{ paddingBottom: 12 }}>
                  <DiaryReadEntry entry={e} theme={theme} padLeft={padLeft} photoWidth={photoWidth} time={new Date(e.recorded_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} />
                </View>
              ))}
            </ScrollView>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
              <View>
                <Rules theme={theme} height={Math.max(800, item.entries.length * 400) + item.entries.reduce((n, e) => n + photoIds(e.body ?? '').length, 0) * photoHeight} />
                {item.entries.map((e, i) => (
                  <View key={e.id} style={{ marginTop: i ? 6 : 0 }}>
                    <DiaryReadEntry
                      entry={e}
                      theme={theme}
                      padLeft={padLeft}
                      photoWidth={photoWidth}
                      time={item.entries.length > 1 ? new Date(e.recorded_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : null}
                    />
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
          {item.editable ? (
            // Writing tools along the bottom of today's page: a photo and text styles behind "A".
            <View style={{ borderTopWidth: 1, borderTopColor: '#00000012' }}>
              {formatOpen && isActive ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingHorizontal: 8, paddingTop: 4, gap: 2 }}>
                  <IconButton icon="format-bold" size={20} iconColor={theme.ink} onPress={() => wrap('**', '**')} accessibilityLabel="Bold" style={{ margin: 0 }} />
                  <IconButton icon="format-underline" size={20} iconColor={theme.ink} onPress={() => wrap('__', '__')} accessibilityLabel="Underline" style={{ margin: 0 }} />
                  <IconButton icon="format-header-1" size={20} iconColor={theme.ink} onPress={() => heading('h1')} accessibilityLabel="Heading" style={{ margin: 0 }} />
                  <IconButton icon="format-header-2" size={20} iconColor={theme.ink} onPress={() => heading('h2')} accessibilityLabel="Subheading" style={{ margin: 0 }} />
                  {(Object.keys(RICH_COLORS) as RichColor[]).map(c => (
                    <Pressable key={c} onPress={() => colorize(c)} accessibilityRole="button" accessibilityLabel={`${c} text`} hitSlop={4} style={{ padding: 6 }}>
                      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: RICH_COLORS[c] }} />
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
                {addingPhotos ? (
                  <View style={{ width: 38, height: 38, margin: 6, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="progressbar" accessibilityLabel={addingPhotos}>
                    <ActivityIndicator size={20} color={theme.ink} />
                  </View>
                ) : (
                  <IconButton icon="image-plus" size={22} iconColor={theme.faint} onPress={addPhoto} accessibilityLabel="Add a photo where you are writing" />
                )}
                {/* The day's overall mood: it shows on the page and in the mood calendar. */}
                <Menu
                  visible={moodOpen && isActive}
                  onDismiss={() => setMoodOpen(false)}
                  anchor={
                    pageMood ? (
                      <Pressable
                        onPress={() => setMoodOpen(true)}
                        accessibilityRole="button"
                        accessibilityLabel={`Mood of the day: ${pageMood}. Tap to change`}
                        style={{ width: 38, height: 38, margin: 6, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.rule ?? '#00000010' }}
                      >
                        <Text style={{ fontSize: 20 }}>{moodEmoji(pageMood)}</Text>
                      </Pressable>
                    ) : (
                      <IconButton icon="emoticon-happy-outline" size={22} iconColor={theme.faint} onPress={() => setMoodOpen(true)} accessibilityLabel="How was your day? Add a mood" />
                    )
                  }
                >
                  {pageMood ? <Menu.Item key="none" title="No mood" leadingIcon="close" onPress={() => { setPageMood(''); setMoodOpen(false); }} /> : null}
                  {MOODS.map(m => (
                    <Menu.Item
                      key={m}
                      title={m}
                      onPress={() => {
                        setPageMood(m === pageMood ? '' : m);
                        setMoodOpen(false);
                      }}
                    />
                  ))}
                </Menu>
                <IconButton
                  icon="format-color-text"
                  size={22}
                  iconColor={formatOpen ? colors.primary : theme.faint}
                  onPress={() => setFormatOpen(v => !v)}
                  accessibilityLabel={formatOpen ? 'Hide text styles' : 'Text styles: bold, underline, colour, headings'}
                />
                <View style={{ flex: 1 }} />
                <Text style={{ color: theme.faint, fontFamily: theme.font, fontSize: 12, marginRight: 10 }}>
                  {wordCount(text)} {wordCount(text) === 1 ? 'word' : 'words'}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding">
      {/* The diary's own name (tap to rename), the page you're on, the date jump and the paper. */}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          {editingName ? (
            <TextInput
              dense
              mode="outlined"
              value={name}
              onChangeText={t => setName(capitalizeWords(t))}
              onBlur={saveName}
              onSubmitEditing={saveName}
              autoFocus
              maxLength={40}
              returnKeyType="done"
            />
          ) : (
            <Pressable onPress={() => setEditingName(true)} accessibilityRole="button" accessibilityLabel={`${trip.title}. Tap to rename your diary`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text variant="headlineSmall" style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
                {trip.title === 'Everyday journal' ? 'My diary' : trip.title}
              </Text>
              <Icon name="pencil-outline" size={16} color={colors.muted} />
            </Pressable>
          )}
          <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
            {active?.editable ? `Today${hint && streak >= 2 ? ` · 🔥 ${streak}-day streak` : ''}${hint && sheets.length > 1 ? ' · swipe for other days' : ''}` : `${formatDay(active?.day ?? today)} · read only`}
          </Text>
        </View>
        {page !== 0 ? <IconButton icon="calendar-today" onPress={() => goTo(today)} accessibilityLabel="Back to today" /> : null}
        <IconButton icon="calendar-month-outline" onPress={openPicker} accessibilityLabel="Mood calendar: go to a day" />
        {/* The paper's own colour, as a dot: tap to choose another. */}
        <Pressable
          onPress={() => setPaperOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Paper: ${theme.name}. Tap to change the paper`}
          hitSlop={8}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: theme.paper, borderWidth: 2, borderColor: theme.dark ? theme.faint : theme.rule ?? colors.outline, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.ink }} />
          </View>
        </Pressable>
      </View>

      {/* One day at a time: drag sideways to turn to the day before or after. */}
      <Animated.View style={{ flex: 1, transform: [{ translateX: slide }] }} {...pan.panHandlers}>
        {active ? renderPage(active) : null}
      </Animated.View>

      {/* The month at a glance: moods and written days; tap one to open it. */}
      <MoodCalendar visible={pickerOpen} onClose={() => setPickerOpen(false)} entries={moodEntries} today={today} onPick={goTo} diaryTripId={trip.id} />
      <Sheet visible={paperOpen} onDismiss={() => setPaperOpen(false)} title="Paper">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {DIARY_THEMES.map(t => {
            const on = t.id === theme.id;
            return (
              <Pressable key={t.id} onPress={() => pickTheme(t.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.name} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <View style={{ alignSelf: 'stretch', aspectRatio: 0.75, borderRadius: 12, backgroundColor: t.paper, borderWidth: on ? 2.5 : 1, borderColor: on ? colors.primary : colors.border, overflow: 'hidden', padding: 8, paddingTop: 10 }}>
                  {t.margin ? <View style={{ position: 'absolute', left: 12, top: 0, bottom: 0, width: 1, backgroundColor: t.margin }} /> : null}
                  {t.rule ? [0, 1, 2, 3].map(n => <View key={n} style={{ position: 'absolute', left: 0, right: 0, top: 26 + n * 14, height: 1, backgroundColor: t.rule! }} />) : null}
                  <Text style={{ color: t.ink, fontFamily: t.font, fontSize: 16, fontWeight: '700', marginLeft: t.margin ? 8 : 0 }}>Aa</Text>
                  {on ? (
                    <View style={{ position: 'absolute', right: 6, bottom: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="check" size={13} color={colors.onPrimary} />
                    </View>
                  ) : null}
                </View>
                <Text style={{ fontSize: 13, fontWeight: on ? '800' : '600', color: on ? colors.primary : colors.onSurface }}>{t.name}</Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}
