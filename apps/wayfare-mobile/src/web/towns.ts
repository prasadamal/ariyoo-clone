import { readTowns, townAt, type Town, type Towns } from './townRules';

let list: Promise<Towns> | null = null;

/** The nearest town, from the list that comes with Wayfare. Null when nothing is near, or the list never arrived. */
export async function nearestTown(latitude: number, longitude: number): Promise<Town | null> {
  const load = async () => {
    const answer = await fetch(`${process.env.EXPO_PUBLIC_WEB_BASE_URL ?? ''}/data/towns.json`);
    if (!answer.ok) throw new Error('No list of towns');
    return readTowns(await answer.json());
  };
  // On the road a download breaks off easily: tried once more before a place goes without its name.
  list ??= load().catch(load);
  try {
    return townAt(await list, latitude, longitude);
  } catch {
    list = null; // asked for again next time
    return null;
  }
}
