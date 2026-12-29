/** Pure rules for usage counts and crash reports (unit-tested); sending lives in telemetry.ts. */

export type QueuedEvent = { kind: 'event' | 'error'; name: string; detail: string | null; at: string };

/** The only usage events the app ever sends: counts, never content. */
export const USAGE_EVENTS = ['app_open', 'trip_created', 'moment_added', 'diary_written', 'expense_added', 'invite_sent', 'invite_joined', 'recap_shared'] as const;
export type UsageEvent = (typeof USAGE_EVENTS)[number];

export const MAX_QUEUE = 100;

/**
 * Strips anything personal from an error text before it leaves the phone: emails, long numbers, places,
 * file paths with names in them, app links and what follows ? or # in a web address. Keeps it short.
 */
export function scrubDetail(text: string | null | undefined, max = 1500): string | null {
  if (!text) return null;
  const out = String(text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    .replace(/wayfare:\/\/\S+/g, 'wayfare://…')
    .replace(/-?\b\d{1,3}\.\d{4,}\b/g, '<place>')
    .replace(/\b\d{6,}\b/g, '<number>')
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1?…')
    .replace(/file:\/\/\S+/g, '<file>')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<token>');
  return out.length > max ? `${out.slice(0, max)}…` : out;
}

/** Adds to the waiting list; the oldest drop off past the cap so storage never grows forever. */
export function enqueue(queue: QueuedEvent[], e: QueuedEvent): QueuedEvent[] {
  const next = [...queue, e];
  return next.length > MAX_QUEUE ? next.slice(next.length - MAX_QUEUE) : next;
}

/** "app_open" is counted once per device per day; other events every time. */
export function shouldCount(name: string, lastOpenDay: string | null, today: string): boolean {
  return name !== 'app_open' || lastOpenDay !== today;
}

export type UsageConsent = 'on' | 'off' | null;

/**
 * The person's answer to "Help improve Wayfare?", as stored on this phone. Nothing is sent until they
 * say yes: no answer yet (null) counts as off, and they are asked once.
 */
export function consentFromStored(raw: string | null | undefined): UsageConsent {
  return raw === 'on' ? 'on' : raw === 'off' ? 'off' : null;
}

/**
 * Crash reports are on unless the person turned them off. Before Dec 2026 one question covered usage
 * counts and crash reports together, so someone who said "No thanks" to that keeps crash reports off
 * until they switch them on in Settings.
 */
export function crashReportsOn(crashStored: string | null | undefined, usageStored: string | null | undefined): boolean {
  if (crashStored === 'on') return true;
  if (crashStored === 'off') return false;
  return usageStored !== 'off';
}

/** Which waiting reports may be sent now: errors need crash reports on, counts need a yes to usage counts. */
export function sendable(queue: QueuedEvent[], usageOn: boolean, crashOn: boolean): QueuedEvent[] {
  return queue.filter(q => (q.kind === 'error' ? crashOn : usageOn));
}

/** The server refused because an install or the whole app sent too much (see the ingest limits). */
export function isRateLimited(message: string | null | undefined): boolean {
  return /rate limit/i.test(message ?? '');
}
