/**
 * One name per state, whatever spelling it came with. The phone's map lookup changes between
 * phones, languages and map updates ("Kerala" one day, "Keralam" the next; "Gandaki Province" vs
 * "Gandaki"), and the destination list writes some differently ("Jammu & Kashmir").
 */
const SAME_STATE: Record<string, string> = {
  keralam: 'Kerala',
  orissa: 'Odisha',
  pondicherry: 'Puducherry',
  uttaranchal: 'Uttarakhand',
  'national capital territory of delhi': 'Delhi',
  'nct of delhi': 'Delhi',
  'new delhi': 'Delhi',
  'jammu & kashmir': 'Jammu and Kashmir',
  'andaman & nicobar': 'Andaman and Nicobar Islands',
  'andaman & nicobar islands': 'Andaman and Nicobar Islands',
  'andaman and nicobar': 'Andaman and Nicobar Islands',
  'dadra & nagar haveli and daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  tamilnadu: 'Tamil Nadu',
  // Nepal: the Everest region is in Koshi Province.
  khumbu: 'Koshi',
};

// The right spellings too, so "kerala" and "Kerala" are one.
for (const v of Object.values(SAME_STATE)) SAME_STATE[v.toLowerCase()] = v;

export function canonicalState(name: string | null | undefined): string {
  let t = (name ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  // "Gandaki Province" and "Gandaki" are one (Nepal, Sri Lanka, Thailand… add the word or don't).
  t = t.replace(/\s+province$/i, '') || t;
  return SAME_STATE[t.toLowerCase()] ?? t;
}

/** Same state? (spelling and case aside) */
export const stateKey = (name: string | null | undefined) => canonicalState(name).toLowerCase();

/**
 * The state a listed destination is in, for places visited. Destinations that cover a whole
 * country or several states ("Krabi & Phuket", "Bhutan") name no single state: they add the
 * country only, and the moments written there add the states.
 */
export function destinationState(d: { region: string }): string {
  if (/ & /.test(d.region) && !SAME_STATE[d.region.trim().toLowerCase()]) return '';
  return canonicalState(d.region);
}
