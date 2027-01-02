/** Place keys: the shared identity that lets travellers heading to the same place find each other. */
import { DESTINATIONS, getDestination, type Destination, type DestinationKind } from '../content/destinations';
import { worldPlaces, type Place } from '../content/worldPlaces';
import type { LatLng } from './geo';
import { destinationState } from './stateNames';

export type { Place } from '../content/worldPlaces';

const GENERIC_WORDS =
  /\b(trek|treks|trekking|trip|tour|journey|vacation|holiday|holidays|travel|weekend|getaway|expedition|backpacking|road trip|roadtrip|visit|the)\b/g;

/** URL-safe slug: lowercase ascii, words joined by "-", max 60 chars. */
export function slugify(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

function core(text: string) {
  return slugify(text.toLowerCase().replace(GENERIC_WORDS, ' '));
}

type Known = { byText: Map<string, Place>; byKey: Map<string, Place>; all: Place[] };
let known: Known | null = null;

/**
 * Every place the app knows: the guides, then the world list. What was typed means a place's own name before
 * another name for one, and both before a key ("Vietnam" is the country, not the guide to Ha Giang whose key it is).
 */
function places(): Known {
  if (known) return known;
  const all: Place[] = [...DESTINATIONS, ...worldPlaces()];
  const byText = new Map<string, Place>();
  const byKey = new Map<string, Place>();
  const name = (text: string, p: Place) => {
    if (text && !byText.has(text)) byText.set(text, p);
  };
  // Two places with one name: the guide, then the country, state or region, then the one with the plain key
  // (La Paz in Bolivia is `la-paz`, the one in Mexico `la-paz-mexico`).
  const first = all.filter(p => p.area);
  const plainKey = all.filter(p => p.key === slugify(p.name));
  for (const group of [DESTINATIONS as Place[], first, plainKey, all]) for (const p of group) name(slugify(p.name), p);
  for (const p of DESTINATIONS) name(core(p.name), p);
  for (const p of all) for (const a of p.aliases ?? []) name(slugify(a), p);
  for (const p of all) {
    if (!byKey.has(p.key)) byKey.set(p.key, p);
    name(p.key, p);
  }
  return (known = { byText, byKey, all });
}

/** The guide or the world list's place behind a journey's saved key. */
export function getPlace(key: string | null | undefined): Place | undefined {
  if (!key) return undefined;
  return getDestination(key) ?? places().byKey.get(key);
}

/** Enough places to stand for a country: more only makes the sums longer. */
const MOST_PLACES = 80;
const byArea = new Map<string, LatLng[]>();
/**
 * The positions of the places known in a country, or in one of its states; the same list each time it is asked for.
 * A large country gives the best known places of each of its states.
 */
export function placesIn(countryCode: string, state = ''): LatLng[] {
  const key = `${countryCode}|${state.toLowerCase()}`;
  const had = byArea.get(key);
  if (had) return had;
  const states = new Map<string, LatLng[]>();
  for (const p of places().all) {
    if (p.countryCode !== countryCode || p.lat == null || p.lng == null) continue;
    const its = destinationState(p);
    if (state && its.toLowerCase() !== state.toLowerCase()) continue;
    if (!states.has(its)) states.set(its, []);
    states.get(its)!.push({ latitude: p.lat, longitude: p.lng });
  }
  const spots: LatLng[] = [];
  const groups = [...states.values()];
  for (let i = 0; spots.length < MOST_PLACES && groups.some(g => i < g.length); i++) spots.push(...groups.flatMap(g => g.slice(i, i + 1)));
  byArea.set(key, spots);
  return spots;
}

const lookUp = (text: string) => places().byText.get(slugify(text)) ?? places().byText.get(core(text));

/**
 * The place a text names: all of it ("Kedarkantha Trek", "EBC"), or one part of it ("Old Manali, Himachal").
 * `whole` is false when the rest names something more ("Rome, Florence, Venice"): the text then says it better.
 */
export function readPlace(text: string | null | undefined): { place: Place; whole: boolean } | undefined {
  if (!text?.trim()) return undefined;
  const direct = lookUp(text);
  if (direct) return { place: direct, whole: true };
  const parts = text.split(/[,/|·–-]+/).filter(p => p.trim());
  const found = parts.map(lookUp);
  // A real place before a state or country: "Thailand, Phuket".
  const at = Math.max(0, found.findIndex(p => p && !p.area));
  let place = found[at];
  if (!place) return undefined;
  // "Niagara Falls, United States": the one in that country. "Paris, Texas" is not the Paris we know.
  const elsewhere = found.find((p, i) => i !== at && p?.area && p.countryCode !== place!.countryCode);
  if (elsewhere) {
    const there = places().all.find(p => p.countryCode === elsewhere.countryCode && slugify(p.name) === slugify(parts[at]));
    if (!there || elsewhere.area !== 'country') return undefined;
    place = there;
  }
  const says = [place.region, place.country].map(slugify);
  const whole = parts.every((p, i) => i === at || (found[i]?.area && says.includes(slugify(found[i]!.name))) || says.includes(slugify(p)));
  // "Kerala, India" is Kerala. "Karnataka, Kukke" names a place inside it that we don't know.
  return place.area && !whole ? undefined : { place, whole };
}

/** Finds a place from free text ("Kedarkantha Trek", "Leh", "EBC"…). */
export function matchDestination(text: string | null | undefined): Place | undefined {
  return readPlace(text)?.place;
}

/** What a journey's place is called on its card: the list's name when the text names just that place, else the text. */
export function tripPlaceName(trip: { place_key?: string | null; destination?: string | null }): string | null {
  const typed = trip.destination?.trim() || null;
  const place = getPlace(trip.place_key);
  if (!place || !typed) return place?.name ?? typed;
  const read = readPlace(typed);
  return read?.whole && read.place.key === place.key ? place.name : typed;
}

/** The text for the box when a place is picked: its name, with the country when another place has the same name. */
export function placeText(p: Place): string {
  return lookUp(p.name)?.key === p.key ? p.name : `${p.name}, ${p.country}`;
}

/** Canonical place key for any destination text (catalog key when known). */
export function placeKeyFor(text: string | null | undefined): string | null {
  if (!text?.trim()) return null;
  const known = matchDestination(text);
  if (known) return known.key;
  const key = core(text.split(',')[0]) || slugify(text);
  return key.length >= 2 ? key : null;
}

export function isValidPlaceKey(key: string | null | undefined) {
  return !!key && /^[a-z0-9-]{2,60}$/.test(key);
}

/** Human label for a place key (catalog name, else Title Cased key). */
export function placeLabel(key: string | null | undefined, fallback?: string | null) {
  if (!key) return fallback ?? '';
  const d = getPlace(key);
  if (d) return d.name;
  if (fallback) return fallback;
  return key
    .split('-')
    .map(w => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** For comparing what is typed: no accents, no marks, small letters. */
const plain = (text: string) =>
  text.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Countries most journeys from India go to (and India): their places come before the others' in the suggestions. */
const OFTEN = new Set('IN NP BT LK MV TH VN ID SG MY KH PH JP KR CN HK AE OM QA GE AZ KZ TR EG MA KE TZ ZA MU SC GB FR IT ES PT DE CH AT NL BE CZ HU GR HR IS NO SE FI DK IE RU US CA MX BR PE AR AU NZ FJ'.split(' '));

type Searched = { place: Place; name: string; others: string[]; around: string[]; rank: number };
let searched: Searched[] | null = null;
function searchable(): Searched[] {
  if (searched) return searched;
  const inCountry = new Map<string, number>();
  return (searched = places().all.map(place => {
    // In its country's order, where the best known come first. A guide counts as well known.
    const n = inCountry.get(place.countryCode) ?? 0;
    const guide = 'tagline' in place;
    if (!guide) inCountry.set(place.countryCode, n + 1);
    return {
      place,
      name: plain(place.name),
      others: (place.aliases ?? []).map(plain),
      around: [plain(place.region), plain(place.country)].filter(Boolean),
      rank: (guide ? 0 : place.area === 'country' ? -1 : place.area ? 1 : n) + (OFTEN.has(place.countryCode) ? 0 : 5),
    };
  }));
}

/** Places for the suggestions under the box, best first: by their name, another name, a word in it, then where they are. */
export function searchPlaces(query: string, limit = 8): Place[] {
  const q = plain(query);
  if (q.length < 2) return [];
  const startsWord = (text: string) => text.startsWith(q) || text.includes(` ${q}`);
  const points = (s: Searched) =>
    s.name === q ? 7
    : s.others.some(o => o === q) ? 6
    : s.name.startsWith(q) ? 5
    : s.others.some(o => o.startsWith(q)) ? 4
    : startsWord(s.name) ? 4
    : q.length > 2 && s.around.some(a => a.startsWith(q)) ? 3
    : q.length > 2 && s.others.some(startsWord) ? 2
    : q.length > 3 && s.name.includes(q) ? 1
    : 0;
  return searchable()
    .map(s => ({ s, p: points(s) }))
    .filter(x => x.p > 0)
    .sort((a, b) => b.p - a.p || a.s.rank - b.s.rank || a.s.name.localeCompare(b.s.name))
    .slice(0, limit)
    .map(x => x.s.place);
}

/** Shown while the box is still empty. */
export function popularPlaces(): Place[] {
  return ['goa', 'manali', 'srinagar', 'ladakh', 'munnar', 'bali', 'dubai', 'country-th', 'singapore', 'paris'].flatMap(k => getPlace(k) ?? []);
}

export type DestinationFilter = {
  query?: string;
  kind?: DestinationKind | null;
  month?: number | null;
  country?: string | null;
};

function score(d: Destination, q: string) {
  const name = d.name.toLowerCase();
  if (name === q) return 100;
  if (name.startsWith(q)) return 80;
  if ([...(d.aliases ?? []), ...(d.covers ?? [])].some(a => a.replace(/-/g, ' ').startsWith(q))) return 70;
  if (name.includes(q)) return 60;
  if (d.region.toLowerCase().includes(q) || d.country.toLowerCase().includes(q)) return 40;
  if (d.highlights.some(h => h.toLowerCase().includes(q)) || d.tagline.toLowerCase().includes(q)) return 20;
  return 0;
}

export function searchDestinations(filter: DestinationFilter = {}): Destination[] {
  const q = filter.query?.trim().toLowerCase() ?? '';
  return DESTINATIONS.map(d => ({ d, s: q ? score(d, q) : 1 }))
    .filter(({ d, s }) => {
      if (s <= 0) return false;
      if (filter.kind && !d.kinds.includes(filter.kind)) return false;
      if (filter.month && !d.bestMonths.includes(filter.month)) return false;
      if (filter.country && d.country !== filter.country) return false;
      return true;
    })
    .sort((a, b) => b.s - a.s || a.d.name.localeCompare(b.d.name))
    .map(({ d }) => d);
}

/** Destinations in their best season for a month (1–12), treks first. */
export function inSeason(month: number) {
  return DESTINATIONS.filter(d => d.bestMonths.includes(month)).sort(
    (a, b) => Number(b.kinds.includes('trek')) - Number(a.kinds.includes('trek')) || a.name.localeCompare(b.name)
  );
}

export function countriesInCatalog() {
  return Array.from(new Set(DESTINATIONS.map(d => d.country)));
}

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
