/** Pure geo helpers (no React Native imports) — shared by stats, maps and tests. */

export type LatLng = { latitude: number; longitude: number };

export type TrackPoint = LatLng & {
  recorded_at: string;
  altitude_m?: number | null;
  accuracy_m?: number | null;
};

const EARTH_RADIUS_M = 6371e3;
/** Same thresholds as the server's verified-route calculation (trip_route_km). */
export const MAX_ACCURACY_M = 75;
export const MAX_SPEED_KMH = 200;

export function haversineM(a: LatLng, b: LatLng) {
  const φ1 = (a.latitude * Math.PI) / 180;
  const φ2 = (b.latitude * Math.PI) / 180;
  const Δφ = ((b.latitude - a.latitude) * Math.PI) / 180;
  const Δλ = ((b.longitude - a.longitude) * Math.PI) / 180;
  const x = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(x)));
}

function seconds(a: string, b: string) {
  return (new Date(b).getTime() - new Date(a).getTime()) / 1000;
}

function speedKmh(a: TrackPoint, b: TrackPoint) {
  return (haversineM(a, b) / Math.max(Math.abs(seconds(a.recorded_at, b.recorded_at)), 1)) * 3.6;
}

/**
 * Drops inaccurate fixes and single-point GPS spikes (a fix that is impossibly fast to
 * reach from *both* neighbours). Input order does not matter; output is chronological.
 */
export function cleanTrack<T extends TrackPoint>(points: T[]): T[] {
  const sorted = points
    .filter(p => (p.accuracy_m ?? 0) <= MAX_ACCURACY_M)
    .sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());
  return sorted.filter((p, i) => {
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    if (!prev || !next) return true;
    return !(speedKmh(prev, p) > MAX_SPEED_KMH && speedKmh(p, next) > MAX_SPEED_KMH);
  });
}

/**
 * The way along a cleaned track, for each of its points: the metres and the flights so far. A flight, or any gap faster
 * than MAX_SPEED_KMH, is no distance.
 */
function wayAlong(clean: TrackPoint[]) {
  let meters = 0;
  let flights = 0;
  return clean.map((p, i) => {
    const dt = i ? seconds(clean[i - 1].recorded_at, p.recorded_at) : 0;
    if (dt > 0) {
      const d = haversineM(clean[i - 1], p);
      if ((d / dt) * 3.6 <= MAX_SPEED_KMH) meters += d;
      else flights++;
    }
    return { meters, flights };
  });
}

/** Distance along a cleaned track, ignoring flights / gaps faster than MAX_SPEED_KMH. */
export function trackDistanceKm(points: TrackPoint[]) {
  const way = wayAlong(cleanTrack(points));
  return (way[way.length - 1]?.meters ?? 0) / 1000;
}

export type ElevationStats = {
  gainM: number;
  lossM: number;
  minM: number | null;
  maxM: number | null;
};

const median3 = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

/**
 * GPS height jumps on its own now and then (one reading 900 m too high): a median of each reading
 * and its neighbours drops a lone jump. The first and last readings have one neighbour only, so each
 * is checked against that neighbour and the slope of the next two (a jump on the very first or last
 * reading is dropped, while a steady climb keeps its real start and end).
 */
export function smoothAltitudes(alts: number[]): number[] {
  const n = alts.length;
  if (n < 3) return alts.slice();
  return alts.map((a, i) => {
    if (i === 0) return median3(a, alts[1], 2 * alts[1] - alts[2]);
    if (i === n - 1) return median3(a, alts[n - 2], 2 * alts[n - 2] - alts[n - 3]);
    return median3(alts[i - 1], a, alts[i + 1]);
  });
}

/**
 * The smallest and the largest number. Not Math.min(...list): a route recorded for months has more
 * points than one call can take.
 */
export function rangeOf(numbers: readonly number[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const n of numbers) {
    if (n < lo) lo = n;
    if (n > hi) hi = n;
  }
  return [lo, hi];
}

export const saneAltitude = (a: unknown): a is number => typeof a === 'number' && a > -500 && a < 9000;

/** The heights along a route, smoothed: a lone jump can't become the "highest point" or count as a climb. */
function heightsAlong(points: TrackPoint[]) {
  const clean = cleanTrack(points);
  const way = wayAlong(clean);
  const heights = clean.flatMap((p, i) => (saneAltitude(p.altitude_m) ? [{ km: way[i].meters / 1000, alt: p.altitude_m, flights: way[i].flights, at: p.recorded_at }] : []));
  const alts = smoothAltitudes(heights.map(h => h.alt));
  return heights.map((h, i) => ({ ...h, alt: alts[i] }));
}

/**
 * Whether the height changed without a climb between two readings: a flight (landing in Leh is no climb), or more than
 * 50 m and faster than 5 m a second, which no road does. Android can go on giving out the old height for a while after
 * the place has changed, and the right one then comes all at once.
 */
const heightJumped = (a: { alt: number; flights: number; at: string }, b: typeof a) =>
  a.flights !== b.flights || Math.abs(b.alt - a.alt) > Math.max(50, 5 * seconds(a.at, b.at));

/** Elevation gain/loss with a hysteresis band so GPS altitude noise is not counted, nor a height that jumped. */
export function elevationStats(points: TrackPoint[], noiseBandM = 8): ElevationStats {
  const heights = heightsAlong(points);
  if (!heights.length) return { gainM: 0, lossM: 0, minM: null, maxM: null };
  let gain = 0;
  let loss = 0;
  let last = heights[0];
  let anchor = last.alt;
  for (const h of heights) {
    if (heightJumped(last, h)) anchor = h.alt;
    last = h;
    const diff = h.alt - anchor;
    if (diff >= noiseBandM) {
      gain += diff;
      anchor = h.alt;
    } else if (diff <= -noiseBandM) {
      loss -= diff;
      anchor = h.alt;
    }
  }
  const [minM, maxM] = rangeOf(heights.map(h => h.alt));
  return { gainM: Math.round(gain), lossM: Math.round(loss), minM, maxM };
}

/** Cumulative-distance vs altitude series for an elevation chart, as long as the route's distance above it (trackDistanceKm). */
export function elevationProfile(points: TrackPoint[], maxSamples = 120) {
  const series = heightsAlong(points);
  if (!series.length) return series;
  // The highest and the lowest point always stay, so "High" under the drawing is the "High point" above it.
  const alts = series.map(p => p.alt);
  const keep = new Set(downsample(series, maxSamples));
  for (const alt of rangeOf(alts)) keep.add(series[alts.indexOf(alt)]);
  return series.filter(p => keep.has(p));
}

export function downsample<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  const step = Math.ceil(items.length / max);
  const out = items.filter((_, i) => i % step === 0);
  if (out[out.length - 1] !== items[items.length - 1]) out.push(items[items.length - 1]);
  return out;
}

export function boundsOf(points: LatLng[]) {
  if (!points.length) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLng = Math.min(minLng, p.longitude);
    maxLng = Math.max(maxLng, p.longitude);
  }
  return { minLat, maxLat, minLng, maxLng };
}

export function regionFor(points: LatLng[], minDelta = 0.02, pad = 1.3) {
  const b = boundsOf(points);
  if (!b) return null;
  return {
    latitude: (b.minLat + b.maxLat) / 2,
    longitude: (b.minLng + b.maxLng) / 2,
    latitudeDelta: Math.max(minDelta, (b.maxLat - b.minLat) * pad),
    longitudeDelta: Math.max(minDelta, (b.maxLng - b.minLng) * pad),
  };
}

/** Rounds a coordinate to a privacy-friendly grid (2 decimals ≈ 1.1 km). */
export function coarsen(value: number, decimals = 2) {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function formatCoords(p: LatLng, decimals = 5) {
  return `${p.latitude.toFixed(decimals)}, ${p.longitude.toFixed(decimals)}`;
}

/** [lng, lat] pairs (GeoJSON order, as returned by the server route preview) → LatLng. */
export function fromLngLatPairs(pairs: unknown): LatLng[] {
  if (!Array.isArray(pairs)) return [];
  return pairs
    .filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number')
    .map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
}
