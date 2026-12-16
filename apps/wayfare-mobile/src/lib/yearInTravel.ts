/**
 * Which year the "so far" pill and the You tab's year tile show. Through January the new year is
 * still nearly empty, so they show the year that just ended (its full story) instead.
 */
export function featuredYear(now = new Date()): { year: number; finished: boolean } {
  const y = now.getFullYear();
  return now.getMonth() === 0 ? { year: y - 1, finished: true } : { year: y, finished: false };
}

/** The year a /wrapped link asks for: this year or last year only; anything else is this year. */
export function wrappedYear(param: string | string[] | undefined, now = new Date()): number {
  const y = now.getFullYear();
  const asked = Number(Array.isArray(param) ? param[0] : param);
  return asked === y - 1 ? y - 1 : y;
}
