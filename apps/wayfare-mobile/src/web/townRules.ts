/** Which town a point belongs to, from public/data/towns.json (scripts/make-towns.mjs). Tested in __tests__/towns.test.ts. */
export type TownList = [country: string, state: string, towns: string][];
export type Town = { name: string; region: string | null; country: string };
type Row = { name: string; state: number; lat: number; lng: number; size: number };
export type Towns = { rows: Row[]; states: { country: string; name: string }[] };

export function readTowns(list: TownList): Towns {
  const rows: Row[] = [];
  const states = list.map(([country, name]) => ({ country, name }));
  list.forEach(([, , towns], state) => {
    let lat = 0;
    let lng = 0;
    for (const line of towns.split(';')) {
      const [name, y, x, size] = line.split(',');
      lat += Number(y);
      lng += Number(x);
      rows.push({ name, state, lat: lat / 100, lng: lng / 100, size: Number(size) || 0 });
    }
  });
  return { rows, states };
}

/** Farther than this from every town (the sea, a desert), no place is named. */
const TOO_FAR_KM = 80;

/** About how far a town reaches from its middle, in km: a big city's edge is still that city. */
const reach = (size: number) => Math.sqrt((1000 * 2 ** size) / (Math.PI * 16000));

export function townAt({ rows, states }: Towns, latitude: number, longitude: number): Town | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const rad = Math.PI / 180;
  const wide = Math.max(0.01, Math.cos(latitude * rad));
  let best: Row | null = null;
  let bestScore = Infinity;
  for (const row of rows) {
    const up = row.lat - latitude;
    if (up > 1.2 || up < -1.2) continue;
    let across = Math.abs(row.lng - longitude);
    if (across > 180) across = 360 - across;
    const km = Math.hypot(up, across * wide) * 111.2;
    if (km > TOO_FAR_KM) continue;
    const score = km - reach(row.size);
    if (score < bestScore) {
      bestScore = score;
      best = row;
    }
  }
  if (!best) return null;
  const state = states[best.state];
  return { name: best.name, region: state.name || null, country: state.country };
}
