// What a home-screen widget shows (pure, tested). The app keeps a small snapshot of journeys for
// the widgets, so they never open the database.
import { featuredTrips, tileCount, tripStatus, type DatedTrip } from '../lib/tripList';

export type WidgetTrip = DatedTrip & { title: string };
export type WidgetSnapshot = { trips: WidgetTrip[]; pins: string[]; savedAt: string };

export const EMPTY_SNAPSHOT: WidgetSnapshot = { trips: [], pins: [], savedAt: '' };

export type TripWidgetView = {
  tripId: string | null;
  title: string;
  label: string;
  big: string;
  caption: string;
};

const LABEL = { ongoing: 'ON THE ROAD', upcoming: 'COMING UP', completed: 'LAST JOURNEY' } as const;

/** The journey you picked for this widget, else the one you're on, else the next one, else the last. */
export function tripWidgetView(snap: WidgetSnapshot, pickedTripId: string | null, today = new Date()): TripWidgetView {
  const picked = pickedTripId ? snap.trips.find(t => t.id === pickedTripId) ?? null : null;
  const f = featuredTrips(snap.trips, today, snap.pins);
  const trip = picked ?? f.ongoing ?? f.upcoming ?? f.completed;
  if (!trip) return { tripId: null, title: 'Plan your next journey', label: 'WAYFARE', big: '+', caption: 'Tap to start' };
  const count = tileCount(trip, today);
  return {
    tripId: trip.id,
    title: trip.title,
    label: LABEL[tripStatus(trip, today)],
    big: count?.value ?? '',
    caption: count?.caption ?? '',
  };
}

/** The deep link a widget button opens. */
export function widgetLink(action: 'moment' | 'record' | 'moments' | 'notes' | 'journey' | 'trip', tripId?: string | null) {
  return action === 'trip' && tripId ? `wayfare://quick/trip?trip=${encodeURIComponent(tripId)}` : `wayfare://quick/${action}`;
}

/** Reads a saved snapshot, tolerating anything broken. */
export function parseSnapshot(raw: string | null | undefined): WidgetSnapshot {
  try {
    const v = JSON.parse(raw ?? '');
    if (!v || !Array.isArray(v.trips)) return EMPTY_SNAPSHOT;
    const trips = v.trips.filter((t: unknown): t is WidgetTrip => !!t && typeof (t as WidgetTrip).id === 'string' && typeof (t as WidgetTrip).title === 'string');
    return { trips, pins: Array.isArray(v.pins) ? v.pins.filter((p: unknown) => typeof p === 'string') : [], savedAt: String(v.savedAt ?? '') };
  } catch {
    return EMPTY_SNAPSHOT;
  }
}
