/** Photo covers for journeys without a photo of their own, picked by the type of journey. */
const ART = {
  road: require('../../assets/covers/road.jpg'), // a car on a mountain road
  sunsetRoad: require('../../assets/covers/sunset-road.jpg'), // a car on a hill road at sunset
  trek: require('../../assets/covers/trek.jpg'), // trekkers on a ridge below snow peaks
  mountains: require('../../assets/covers/mountains.jpg'), // backpackers climbing a rocky trail
  islands: require('../../assets/covers/islands.jpg'), // a green bay with a boat
  beach: require('../../assets/covers/beach.jpg'), // palms and a beach at sunset
  beachCafe: require('../../assets/covers/beach-cafe.jpg'), // a beach shack at sunset
  heritage: require('../../assets/covers/heritage.jpg'), // a palace balcony in Rajasthan
  market: require('../../assets/covers/market.jpg'), // a traveller in an old-town market
  world: require('../../assets/covers/world.jpg'), // landmarks from around the world
};
type Art = keyof typeof ART;

// Types with two pictures alternate between them (by journey), so two road trips don't look the same.
const BY_TYPE: Record<string, Art[]> = {
  road: ['road', 'sunsetRoad'],
  trek: ['trek'],
  backpacking: ['mountains'],
  wildlife: ['islands'],
  beach: ['beach', 'beachCafe'],
  pilgrimage: ['heritage'],
  city: ['market'],
  international: ['world'],
};
const FALLBACK: Art[] = ['beachCafe', 'sunsetRoad'];

/** A journey's type → its cover; custom types (and none) get a sunset. `seed` (the journey id) picks between pictures. */
export function coverArtFor(tripType: string | null | undefined, seed?: string | null): number {
  const options = BY_TYPE[tripType ?? ''] ?? FALLBACK;
  let h = 0;
  for (const c of seed ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ART[options[h % options.length]];
}
