// Where an app-icon shortcut or a home-screen widget button lands (pure, so it's tested).
import { featuredTrips, type DatedTrip } from './tripList';

export type QuickAction = 'moment' | 'record' | 'moments' | 'notes' | 'journey' | 'trip';

export const QUICK_ACTIONS: readonly QuickAction[] = ['moment', 'record', 'moments', 'notes', 'journey', 'trip'];

/**
 * A tap on a shortcut or a widget button: made just now, the second half of a double tap, an old one handed
 * over again, or there is no telling.
 */
export type Launch = 'new' | 'again' | 'old' | 'unknown';

/** Only the mark now on the shortcuts and the widget is new (see launchMark.ts). */
export function judgeLaunch(mark: string | undefined, current: string | null): Exclude<Launch, 'again'> {
  if (!mark) return 'unknown';
  return mark === current ? 'new' : 'old';
}

/**
 * moment/record: the journey you're on (ready to write, or recording); with none, a moment goes to today's diary page and record to Journeys.
 * The microphone starts by itself only for a tap made just now (`startMic`); otherwise record opens the journey.
 * moments: that journey's moments (or the last one you finished). notes: the journey you're on or
 * the next one. journey: a new journey (sign-up first for guests). trip: that journey.
 */
export function quickTarget<T extends DatedTrip>(
  action: string,
  trips: T[],
  opts: { today?: Date; pins?: string[]; canStartJourney: boolean; tripId?: string | null; startMic?: boolean }
): string {
  const { ongoing, upcoming, completed } = featuredTrips(trips, opts.today ?? new Date(), opts.pins ?? []);
  const diary = '/(tabs)/journal';
  switch (action) {
    case 'moment':
      return ongoing ? `/trip/${ongoing.id}?start=compose` : diary;
    case 'record':
      // The diary has no voice notes: with no journey on the road the shortcut opens Journeys (and says why).
      return ongoing ? `/trip/${ongoing.id}${opts.startMic ? '?start=record' : ''}` : '/(tabs)';
    case 'moments': {
      const t = ongoing ?? completed ?? upcoming;
      return t ? `/trip/${t.id}` : diary;
    }
    case 'notes': {
      const t = ongoing ?? upcoming ?? completed;
      return t ? `/trip/${t.id}?tab=pack` : '/(tabs)';
    }
    case 'journey':
      return opts.canStartJourney ? '/trip/new' : '/register?reason=journey';
    case 'trip':
      return opts.tripId && trips.some(t => t.id === opts.tripId) ? `/trip/${opts.tripId}` : '/(tabs)';
    default:
      return '/(tabs)';
  }
}

export type AppShortcut = { id: string; title: string; icon: string; params: { href: string } };

/**
 * Long-press the app icon: New moment, Start a journey, Voice note, Trip notes (the Notes tab, packing list inside). Android uses the
 * shortcut images from app.config.ts; iPhone uses Apple's built-in symbols. None elsewhere. `mark`: see launchMark.ts.
 */
export function appShortcuts(os: string, mark?: string): AppShortcut[] {
  if (os !== 'android' && os !== 'ios') return [];
  const ios = os === 'ios';
  const k = mark ? `?k=${mark}` : '';
  return [
    { id: 'moment', title: 'New moment', icon: ios ? 'symbol:square.and.pencil' : 'shortcut_moment', params: { href: `/quick/moment${k}` } },
    { id: 'journey', title: 'Start a journey', icon: ios ? 'symbol:map' : 'shortcut_journey', params: { href: `/quick/journey${k}` } },
    { id: 'record', title: 'Record a voice note', icon: ios ? 'symbol:mic' : 'shortcut_record', params: { href: `/quick/record${k}` } },
    {
      id: 'notes',
      title: 'Trip notes',
      icon: ios ? 'symbol:note.text' : 'shortcut_notes',
      params: { href: `/quick/notes${k}` },
    },
  ];
}
