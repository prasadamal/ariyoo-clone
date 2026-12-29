import { readTowns, townAt, type Town, type Towns } from './townRules';

let list: Promise<Towns> | null = null;

/** The nearest town, from the list that comes with Wayfare. Null when nothing is near, or the list never arrived. */
export async function nearestTown(latitude: number, longitude: number): Promise<Town | null> {
  list ??= fetch(`${process.env.EXPO_PUBLIC_WEB_BASE_URL ?? ''}/data/towns.json`).then(async answer => {
    if (!answer.ok) throw new Error('No list of towns');
    return readTowns(await answer.json());
  });
  try {
    return townAt(await list, latitude, longitude);
  } catch {
    list = null; // asked for again next time
    return null;
  }
}
