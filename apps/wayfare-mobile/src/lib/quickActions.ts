// Where an app-icon shortcut or a home-screen widget button lands (pure, so it's tested).
import { featuredTrips, type DatedTrip } from './tripList';

export type QuickAction = 'moment' | 'record' | 'moments' | 'notes' | 'journey' | 'trip';

export const QUICK_ACTIONS: readonly QuickAction[] = ['moment', 'record', 'moments', 'notes', 'journey', 'trip'];

/**
 * moment/record: the journey you're on (ready to write, or recording); with none, a moment goes to today's diary page and record to Journeys.
 * moments: that journey's moments (or the last one you finished). notes: the journey you're on or
 * the next one. journey: a new journey (sign-up first for guests). trip: that journey.
 */
export function quickTarget<T extends DatedTrip>(
  action: string,
  trips: T[],
  opts: { today?: Date; pins?: string[]; canStartJourney: boolean; tripId?: string | null }
): string {
  const { ongoing, upcoming, completed } = featuredTrips(trips, opts.today ?? new Date(), opts.pins ?? []);
  const diary = '/(tabs)/journal';
  switch (action) {
    case 'moment':
      return ongoing ? `/trip/${ongoing.id}?start=compose` : diary;
    case 'record':
      // The diary has no voice notes: with no journey on the road the shortcut opens Journeys (and says why).
      return ongoing ? `/trip/${ongoing.id}?start=record` : '/(tabs)';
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
