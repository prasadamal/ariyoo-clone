/**
 * Whether a location reading can mark a moment as verified (pure; unit-tested): it must come from
 * the phone itself (Android flags fake-GPS apps as "mocked"), be recent, and be accurate enough to
 * name the place.
 */
export function trustedFix(fix: { mocked?: boolean | null; accuracy?: number | null; timestamp?: number | null }, now = Date.now()): boolean {
  if (fix.mocked) return false;
  if (fix.accuracy == null || !(fix.accuracy > 0) || fix.accuracy > 150) return false;
  if (fix.timestamp == null || now - fix.timestamp > 2 * 60_000 || fix.timestamp - now > 60_000) return false;
  return true;
}

/** A moment's place is verified when it kept the point (only trusted readings keep one). */
export function isVerifiedPlace(e: { latitude?: number | null; longitude?: number | null }): boolean {
  return e.latitude != null && e.longitude != null;
}

/** How far a moment's time may be from its pin reading and still keep the point. */
export const PIN_SLACK_MS = 30 * 60_000;

/**
 * The pin reads where the phone is now. A moment dated to another time (an earlier day of the
 * journey, or a photo's own time) keeps the place's name but not the point: "now" isn't proof of then.
 */
export function pinFitsMoment(fixedAt: number | null | undefined, recordedAt: string): boolean {
  if (fixedAt == null) return false;
  const at = Date.parse(recordedAt);
  return Number.isFinite(at) && Math.abs(at - fixedAt) <= PIN_SLACK_MS;
}
