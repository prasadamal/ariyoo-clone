/**
 * One name per state, whatever spelling the phone's map lookup gave (it changes between phones,
 * languages and map updates: "Kerala" one day, "Keralam" the next).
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
  'andaman & nicobar islands': 'Andaman and Nicobar Islands',
  'dadra & nagar haveli and daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'tamilnadu': 'Tamil Nadu',
};

// The right spellings too, so "kerala" and "Kerala" are one.
for (const v of Object.values(SAME_STATE)) SAME_STATE[v.toLowerCase()] = v;

export function canonicalState(name: string | null | undefined): string {
  const t = (name ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  return SAME_STATE[t.toLowerCase()] ?? t;
}
