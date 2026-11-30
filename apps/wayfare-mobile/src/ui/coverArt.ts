/** Photo covers for journeys without a photo of their own, picked by the type of journey. */
const ART = {
  road: require('../../assets/covers/road.jpg'), // a car on a coastal road at sunset
  trek: require('../../assets/covers/trek.jpg'), // a hiker on a mountain trail
  mountains: require('../../assets/covers/mountains.jpg'), // snow peaks above misty forest
  beach: require('../../assets/covers/beach.jpg'), // turquoise water and an island
  heritage: require('../../assets/covers/heritage.jpg'), // a decorated elephant before Hawa Mahal
  town: require('../../assets/covers/town.jpg'), // a flower-lined old-town lane with cafés
  desert: require('../../assets/covers/desert.jpg'), // a jeep on an open desert road
  london: require('../../assets/covers/london.jpg'), // Big Ben, a red bus on the bridge
  cafe: require('../../assets/covers/cafe.jpg'), // a beach café under palms at sunset
};

const BY_TYPE: Record<string, keyof typeof ART> = {
  road: 'road',
  trek: 'trek',
  backpacking: 'desert',
  wildlife: 'mountains',
  beach: 'beach',
  pilgrimage: 'heritage',
  city: 'town',
  international: 'london',
};

/** A journey's type → its cover; custom types (and none) get the beach café at sunset. */
export function coverArtFor(tripType: string | null | undefined): number {
  return ART[BY_TYPE[tripType ?? ''] ?? 'cafe'];
}
