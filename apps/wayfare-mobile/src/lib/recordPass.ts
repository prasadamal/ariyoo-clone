/**
 * A voice note starts by itself only after a tap on Wayfare's own shortcut or widget. Any web page or app can
 * open wayfare://trip/<id>?start=record, so the quick-action screen leaves a pass here, in memory, and the
 * journey's page starts the microphone only when it finds one. It works once, and only for that journey.
 */
let pass: string | null = null;

/** Before going to a quick action's page (see quickTarget). */
export function leaveRecordPass(target: string) {
  pass = target.endsWith('?start=record') ? target : null;
}

export function takeRecordPass(tripId: string): boolean {
  const mine = pass === `/trip/${tripId}?start=record`;
  pass = null;
  return mine;
}
