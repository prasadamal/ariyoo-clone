/** What the journey recap picture shows and the caption it is shared with (app/trip/recap/[id].tsx). */

export type RecapFact = { value: string; label: string };

/**
 * The numbers on the recap picture: days, moments, photos and, when a route was recorded, the
 * distance. Never money: nobody wants their spending on a story.
 */
export function recapFacts(input: { days: number; moments: number; photos: number; km: string | null }): RecapFact[] {
  const facts: RecapFact[] = [
    { value: String(input.days), label: input.days === 1 ? 'day' : 'days' },
    { value: String(input.moments), label: input.moments === 1 ? 'moment' : 'moments' },
    { value: String(input.photos), label: input.photos === 1 ? 'photo' : 'photos' },
  ];
  if (input.km) {
    // The number alone stays big ("108"), the unit moves to the label ("km travelled"), so a long
    // distance like "1,240 km" doesn't have to shrink or get cut off in its column.
    const unit = input.km.match(/^(.+?)\s(km|m)$/);
    facts.push(unit ? { value: unit[1], label: `${unit[2]} travelled` } : { value: input.km, label: 'travelled' });
  }
  return facts;
}

/** The text that goes with the picture: the trip link when it's included, else a plain line. */
export function recapCaption(title: string, url: string | null): string {
  return url ? `${title}: the full journey, day by day\n${url}` : `${title}, journaled on Wayfare`;
}
