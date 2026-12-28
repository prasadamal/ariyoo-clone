/** When Wayfare asks for a newer version of its own code, and when it offers one that it downloaded. Pure, tested. */

/** An app that is only brought back to the front asks again after this long. Every start asks anyway. */
export const ASK_EVERY_MS = 60 * 60 * 1000;

/** `since`: how long ago it asked (msSince in phoneClock.ts). */
export const timeToAsk = (since: number) => since >= ASK_EVERY_MS;

/**
 * False for a version that broke at its start on this phone. The phone never runs it again, but reports it as
 * downloaded at every start: "Restart" would change nothing, each time.
 */
export const runsHere = (answer: { reason?: string }) => answer.reason !== 'updatePreviouslyFailed';

/**
 * True for the version that is running. A start that waits for a new version runs it at once, and the phone still
 * reports it as downloaded: a restart would change nothing.
 */
export const runsAlready = (downloaded: string | undefined, running: string | null) =>
  Boolean(downloaded) && downloaded?.toLowerCase() === running?.toLowerCase();

/**
 * False for a version made for a build with other native code. The phone never runs one, but reports it as downloaded.
 * Expo's server doesn't send any; this is for the day it does.
 */
export function fitsBuild(made: object | undefined, build: string | null) {
  const madeFor = made && 'runtimeVersion' in made ? made.runtimeVersion : null;
  return !madeFor || !build || madeFor === build;
}
