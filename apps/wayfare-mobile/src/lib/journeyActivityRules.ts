/**
 * iPhone Live Activity (Lock Screen + Dynamic Island) for route recording and live location:
 * pure rules, tested in __tests__/journey-activity.test.ts. journeyActivity.ts does the calls.
 */

/** What the Live Activity shows. Plain JSON: it crosses into iOS's widget process. */
export type JourneyActivityProps = {
  route: boolean;
  live: boolean;
  /** When the current recording (or, with no route, the live link) started, for the ticking timer. */
  startedAt: number;
  /** The journey's route so far ("12.4 km"), or null before there is any. */
  km: string | null;
  /** When the live link ends, or null. */
  liveUntil: number | null;
};

/** What the location service is doing now (from locationTask.ts). */
export type ActivityIntent = { tripId: string | null; liveUntil: number | null };

/** What this phone remembers about the activity it started (storage; the task may run fresh). */
export type StoredActivity = { tripId: string | null; props: JourneyActivityProps; kmAt: number };

export type ActivityStep =
  | { kind: 'none' }
  | { kind: 'end' }
  | { kind: 'start' | 'update'; props: JourneyActivityProps; url: string };

export function activityUrl(tripId: string | null): string {
  return tripId ? `wayfare://trip/${tripId}` : 'wayfare://safety';
}

/**
 * The step that makes the Live Activity match the location service. `running` is whether iOS still
 * shows one (people can dismiss it, or switch Live Activities off for Wayfare).
 */
export function activityStep(stored: StoredActivity | null, running: boolean, intent: ActivityIntent, now: number): ActivityStep {
  const route = !!intent.tripId;
  const live = intent.liveUntil != null && intent.liveUntil > now;
  if (!route && !live) return running || stored ? { kind: 'end' } : { kind: 'none' };
  const current = running ? stored : null;
  // A new recording (or a different journey) restarts the timer and the distance; otherwise keep them.
  const sameRoute = !!current && current.tripId === intent.tripId && current.props.route === route;
  const props: JourneyActivityProps = {
    route,
    live,
    startedAt: sameRoute ? current!.props.startedAt : now,
    km: sameRoute && route ? current!.props.km : null,
    liveUntil: live ? intent.liveUntil : null,
  };
  if (!current) return { kind: 'start', props, url: activityUrl(intent.tripId) };
  const same =
    current.props.route === props.route &&
    current.props.live === props.live &&
    current.props.liveUntil === props.liveUntil &&
    current.props.startedAt === props.startedAt &&
    current.tripId === intent.tripId;
  return same ? { kind: 'none' } : { kind: 'update', props, url: activityUrl(intent.tripId) };
}

/** "0.8 km", "12.4 km", "143 km"; null under 50 m (nothing worth showing yet). */
export function formatActivityKm(km: number): string | null {
  if (!Number.isFinite(km) || km < 0.05) return null;
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

/** Distance on the Lock Screen is worked out at most every two minutes (it reads the whole route). */
export const KM_REFRESH_MS = 2 * 60_000;

export function kmDue(stored: StoredActivity | null, tripId: string | null, now: number): boolean {
  return !!stored && !!tripId && stored.tripId === tripId && now - stored.kmAt >= KM_REFRESH_MS;
}
