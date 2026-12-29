/**
 * The small round badge on each moment of a shared journey: the writer's initials, in a colour of their own.
 * No phone dependencies (unit-tested).
 *
 * Initials: one letter of the first name. If two people in the journey share it, both get two letters of
 * the first name (Amal and Anu: AM, AN). If that still matches (two people called Amal), first and last
 * initials (Amal Prasad AP, Amal Menon AM). A number is added only if even that matches.
 *
 * Colours: a soft tint, the initials in its deep shade and a fine ring, from a set that sits with
 * Wayfare's purple and orange. The owner is always Wayfare purple. Everyone else gets the colour their
 * account leans to, or the next free one, so no two people in a journey share a colour and a person keeps
 * theirs while the journey's people stay the same.
 */

export type PartnerTone = { background: string; text: string; ring: string };

export const PARTNER_TONES: readonly PartnerTone[] = [
  { background: '#f1e4f9', text: '#6a01a3', ring: '#dcc2ef' }, // Wayfare purple: the owner
  { background: '#fff1e0', text: '#9a4a00', ring: '#fbd5a8' },
  { background: '#e0f2ef', text: '#0f6b5f', ring: '#b3ded6' },
  { background: '#fde8ef', text: '#a3164a', ring: '#f4bfd0' },
  { background: '#e8eefb', text: '#2b4ea8', ring: '#c3d0f1' },
  { background: '#eef2dc', text: '#556b12', ring: '#d3dea8' },
  { background: '#fdebe5', text: '#a8381c', ring: '#f4c4b4' },
  { background: '#e2f2f9', text: '#0e6a8c', ring: '#b2dcec' },
  { background: '#f3e9f5', text: '#7b3a86', ring: '#ddc5e3' },
  { background: '#f4eee4', text: '#6e5426', ring: '#dfd0b3' },
  { background: '#eceef2', text: '#3f4a5a', ring: '#cdd2da' },
];

/** The same tones for dark mode: a deep tint with the initials in a light shade. */
export const PARTNER_TONES_DARK: readonly PartnerTone[] = [
  { background: '#3a1656', text: '#e3c6f7', ring: '#5b2d80' },
  { background: '#4a2c0c', text: '#ffd3a1', ring: '#6b4419' },
  { background: '#103b36', text: '#a8e3d8', ring: '#1d5a52' },
  { background: '#4a1428', text: '#f7bfd1', ring: '#6c2340' },
  { background: '#18264d', text: '#c3d0f5', ring: '#2a3c72' },
  { background: '#2c3410', text: '#d6e2a3', ring: '#434e1c' },
  { background: '#4a1d12', text: '#f6c3b2', ring: '#6c2f20' },
  { background: '#0d3343', text: '#ade0f1', ring: '#1a4d62' },
  { background: '#3b1c42', text: '#e2c3e8', ring: '#572d60' },
  { background: '#3a2f1c', text: '#e5d3b0', ring: '#55472c' },
  { background: '#262b33', text: '#d0d5de', ring: '#3b424e' },
];

export type FacePerson = { user_id: string; display_name: string | null; username: string | null; role?: string | null };
export type PersonFace = { initials: string; tone: number; name: string; username: string | null };

const letters = (s: string) => Array.from(s.normalize('NFC')).filter(c => /\p{L}|\p{N}/u.test(c));

/** First and last name from what people call themselves; a username when they set no name. */
export function nameParts(p: Pick<FacePerson, 'display_name' | 'username'>): { first: string; last: string } {
  const words = (p.display_name ?? '').trim().split(/\s+/).filter(w => letters(w).length);
  if (words.length) return { first: words[0], last: words.length > 1 ? words[words.length - 1] : '' };
  const handle = (p.username ?? '').replace(/^@+/, '');
  const parts = handle.split(/[._]+/).filter(w => letters(w).length);
  return { first: parts[0] ?? handle ?? '', last: parts.length > 1 ? parts[parts.length - 1] : '' };
}

const upper = (s: string) => s.toLocaleUpperCase();
const firstLetter = (s: string) => upper(letters(s)[0] ?? '?');
const twoLetters = (s: string) => upper(letters(s).slice(0, 2).join('') || '?');

function groupBy<T>(items: T[], key: (t: T) => string) {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return out;
}

/** Initials for everyone in a journey, by user id. */
export function initialsFor(people: FacePerson[]): Record<string, string> {
  const out: Record<string, string> = {};
  const named = people.map(p => ({ id: p.user_id, ...nameParts(p) }));
  for (const [one, g1] of groupBy(named, p => firstLetter(p.first))) {
    if (g1.length === 1) {
      out[g1[0].id] = one;
      continue;
    }
    for (const [two, g2] of groupBy(g1, p => twoLetters(p.first))) {
      if (g2.length === 1) {
        out[g2[0].id] = two;
        continue;
      }
      for (const [fl, g3] of groupBy(g2, p => firstLetter(p.first) + (p.last ? firstLetter(p.last) : ''))) {
        g3.forEach((p, n) => (out[p.id] = g3.length === 1 ? fl : `${fl}${n + 1}`));
      }
    }
  }
  return out;
}

/** A small stable number from an account id, so a person leans to the same colour in every journey. */
function lean(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Colours by user id. People come in the order they joined (the owner first, as trip_people lists them),
 * so with more people than colours the earliest keep theirs.
 */
export function tonesFor(people: Pick<FacePerson, 'user_id' | 'role'>[]): Record<string, number> {
  const out: Record<string, number> = {};
  const taken = new Set<number>();
  const spare = PARTNER_TONES.length - 1;
  const owner = people.find(p => p.role === 'owner') ?? null;
  if (owner) {
    out[owner.user_id] = 0;
    taken.add(0);
  }
  for (const p of people) {
    if (p === owner || out[p.user_id] !== undefined) continue;
    const start = 1 + (lean(p.user_id) % spare);
    let tone = start;
    for (let step = 0; step < spare && taken.has(tone); step++) tone = 1 + ((start - 1 + step + 1) % spare);
    out[p.user_id] = tone;
    taken.add(tone);
  }
  return out;
}

/** Everything a badge needs, by user id. */
export function facesFor(people: FacePerson[]): Record<string, PersonFace> {
  const initials = initialsFor(people);
  const tones = tonesFor(people);
  return Object.fromEntries(
    people.map(p => [
      p.user_id,
      {
        initials: initials[p.user_id] ?? '?',
        tone: tones[p.user_id] ?? 0,
        name: p.display_name || (p.username ? `@${p.username}` : 'Traveller'),
        username: p.username,
      },
    ])
  );
}
