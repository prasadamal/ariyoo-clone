export const TRIP_TYPES: { value: string; label: string; icon: string }[] = [
  { value: 'trek', label: 'Trek', icon: 'hiking' },
  { value: 'road', label: 'Road trip', icon: 'car-side' },
  { value: 'backpacking', label: 'Backpacking', icon: 'bag-personal-outline' },
  { value: 'city', label: 'City', icon: 'city-variant-outline' },
  { value: 'beach', label: 'Beach', icon: 'beach' },
  { value: 'pilgrimage', label: 'Pilgrimage', icon: 'meditation' },
  { value: 'wildlife', label: 'Wildlife', icon: 'paw' },
  { value: 'international', label: 'Abroad', icon: 'airplane' },
  // Places you keep going to (food spots, theatres, cafés): its tile says Collection, not On Going or Coming Soon.
  { value: 'collection', label: 'Collection', icon: 'bookmark-multiple-outline' },
];

/**
 * The type of journey a destination suggests, from its main character (the first of its kinds):
 * Goa → Beach, Spiti → Road trip, Kedarkantha → Trek. Outside India, anything but a trek, a beach or
 * wildlife is Abroad. Null when the place doesn't say clearly (a hill town): the type stays as it is.
 */
export function typeForDestination(d: { countryCode?: string | null; kinds: readonly string[] }): string | null {
  const kinds = d.kinds;
  const first = kinds[0];
  let t: string | null = null;
  if (kinds.includes('trek') && (first === 'trek' || first === 'mountain')) t = 'trek';
  else if (first === 'beach' || first === 'island') t = 'beach';
  else if (first === 'wildlife') t = 'wildlife';
  else if (first === 'spiritual') t = 'pilgrimage';
  else if (first === 'city' || first === 'heritage') t = 'city';
  else if (first === 'road' || first === 'desert' || (first === 'mountain' && kinds.includes('road'))) t = 'road';
  if (d.countryCode && d.countryCode !== 'IN' && t !== 'trek' && t !== 'beach' && t !== 'wildlife') return 'international';
  return t;
}

const BASE: Record<string, string[]> = {
  trek: [
    'Broken-in trekking shoes',
    'Layered clothing + rain shell',
    'Headlamp + spare batteries',
    'Water bottles / hydration',
    'Water purification tablets',
    'First aid + personal meds',
    'Sunscreen & lip balm',
    'Snacks & electrolytes',
    'Trekking poles',
    'Backpack rain cover',
    'ID, permits & cash in a waterproof pouch',
  ],
  road: [
    'Licence, RC & insurance papers',
    'Spare tyre & tool kit',
    'Offline maps downloaded',
    'Car charger & cables',
    'First aid kit',
    'Snacks & water',
    'Power bank',
  ],
  backpacking: [
    'ID / passport + photocopies',
    'Padlock for hostel lockers',
    'Microfibre towel',
    'Universal adapter',
    'Headlamp',
    'Reusable water bottle',
    'Travel insurance details',
  ],
  city: ['Comfortable walking shoes', 'Day pack', 'Power bank', 'Reusable water bottle', 'Offline city map', 'Universal adapter'],
  beach: ['Swimwear', 'Reef-safe sunscreen', 'Sunglasses & hat', 'Flip-flops', 'Dry bag for phone', 'After-sun / aloe gel'],
  pilgrimage: ['Modest clothing', 'Slip-on footwear', 'Small purse for offerings', 'Water bottle', 'Rain poncho', 'Personal meds'],
  wildlife: ['Neutral-coloured clothing', 'Binoculars', 'Camera + zoom lens', 'Insect repellent', 'Safari permit printouts', 'Cap & sunscreen'],
  international: [
    'Passport (6+ months validity)',
    'Visa / e-visa printout',
    'Travel insurance',
    'Forex card + some cash',
    'Universal adapter',
    'Offline maps & translator',
    'Document copies in the cloud',
  ],
};

const HIGH_ALTITUDE = [
  'Down jacket & thermal base layers',
  'Gloves, beanie & buff',
  'UV400 sunglasses',
  'Altitude meds — consult a doctor before the trip',
];

const WINTER = ['Microspikes & gaiters', 'Hand & toe warmers'];

/** Packing list for a new journey, adapted to the destination's altitude and season. */
export function packingTemplate(tripType: string, opts: { maxAltitudeM?: number; startMonth?: number | null } = {}) {
  const list = [...(BASE[tripType] ?? BASE.trek)];
  if ((opts.maxAltitudeM ?? 0) >= 3500) list.push(...HIGH_ALTITUDE);
  const m = opts.startMonth;
  if ((opts.maxAltitudeM ?? 0) >= 2500 && m != null && [11, 12, 1, 2, 3].includes(m)) list.push(...WINTER);
  return Array.from(new Set(list));
}
