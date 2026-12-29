/**
 * A journey's notes (Wi-Fi password, hotel address, check-in…), kept in the journey's existing
 * `notes` text so they back up and sync like before, with no new table.
 *
 * Stored as plain text: one note per block, blocks separated by an empty line, and a note's first
 * line "Title: text". Notes written before (free text, or shared in from another app) read as notes
 * without a title, so nothing already saved is lost.
 */

/**
 * raw: the note exactly as it was stored, when it was read from the journey. A note that isn't
 * changed is written back as it was, so editing one note doesn't reformat the others.
 */
export type TripNote = { title: string | null; text: string; raw?: string };

/** The most a journey's notes may hold in total (the same limit as before). */
export const MAX_NOTES_TEXT = 20000;
export const MAX_NOTE_TITLE = 40;

/** Kinds offered as chips when adding a note; each fills the title. */
export const NOTE_KINDS = ['Wi-Fi password', 'Address', 'Check-in', 'Phone', 'Other'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/**
 * The kind that shows as chosen: the one the title names, else "Other" once it was tapped or a title of
 * your own is typed. Nothing on a new note that has no title yet.
 */
export function noteKind(title: string, other: boolean): NoteKind | null {
  const typed = title.trim().toLowerCase();
  const named = NOTE_KINDS.find(k => k !== 'Other' && k.toLowerCase() === typed);
  return named ?? (other || typed ? 'Other' : null);
}

const TITLE_LINE = /^([^:\n/]{1,40}):[ \t]*(.*)$/;

/** Whether the colon there belongs to a time ("Check-in 2:00 pm"): it stands right between two digits. */
const inTime = (line: string, colon: number) => /^\d:\d$/.test(line.slice(Math.max(0, colon - 1), colon + 2));

export function parseNotes(raw: string | null | undefined): TripNote[] {
  const text = (raw ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  return text
    .split(/\n[ \t]*\n+/)
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => {
      const [first, ...rest] = block.split('\n');
      const m = TITLE_LINE.exec(first);
      // "https://…" is a link and "Check-in 2:00 pm" has a time in it: neither has a title. "Title:" with
      // nothing after keeps the next lines as its text.
      if (m && !m[2].startsWith('//') && !inTime(first, m[1].length)) {
        const body = [m[2], ...rest].join('\n').trim();
        if (body) return { title: m[1].trim(), text: body, raw: block };
      }
      return { title: null, text: block, raw: block };
    });
}

/** One note as stored: its text loses empty lines inside it (an empty line starts the next note). */
function noteBlock(n: TripNote): string {
  if (n.raw !== undefined) return n.raw;
  const text = n.text.replace(/\r\n?/g, '\n').replace(/\n[ \t]*\n+/g, '\n').trim();
  const title = (n.title ?? '').replace(/[:\n]/g, ' ').trim().slice(0, MAX_NOTE_TITLE);
  return title ? `${title}: ${text}` : text;
}

/** The notes back as the journey's text (null when there are none). */
export function serializeNotes(notes: TripNote[]): string | null {
  const blocks = notes.filter(n => n.text.trim()).map(noteBlock);
  return blocks.length ? blocks.join('\n\n') : null;
}

/** Whether these notes still fit in a journey (under the total limit once saved). */
export function notesFit(notes: TripNote[]): boolean {
  return (serializeNotes(notes) ?? '').length <= MAX_NOTES_TEXT;
}

export type NoteIcon = 'wifi' | 'map-marker-outline' | 'clipboard-text-outline' | 'phone-outline' | 'note-text-outline';

/** The icon shown beside a note, from words in its title. */
export function noteIcon(title: string | null): NoteIcon {
  const t = (title ?? '').toLowerCase();
  if (/wi-?fi|password|wlan/.test(t)) return 'wifi';
  if (/address|hotel|stay|location|where/.test(t)) return 'map-marker-outline';
  if (/check-?in|check-?out|booking|reservation|ticket|pnr/.test(t)) return 'clipboard-text-outline';
  if (/phone|call|number|contact|mobile/.test(t)) return 'phone-outline';
  return 'note-text-outline';
}

/** Address-like notes get "Open in Maps". */
export function isPlaceNote(title: string | null): boolean {
  return noteIcon(title) === 'map-marker-outline';
}

/** The same stored note in a list read again (matched by its stored text), or -1 when it's gone. */
export function findNote(notes: TripNote[], note: TripNote): number {
  if (note.raw !== undefined) return notes.findIndex(n => n.raw === note.raw);
  return notes.findIndex(n => n.title === note.title && n.text === note.text);
}

/**
 * The notes with one changed (next) or deleted (next null), applied to the journey's notes as they are
 * now. Null when that note is no longer there (changed meanwhile, say by a sync): nothing is changed.
 */
export function changeNote(notes: TripNote[], original: TripNote, next: TripNote | null): TripNote[] | null {
  const at = findNote(notes, original);
  if (at < 0) return null;
  return next ? notes.map((n, i) => (i === at ? next : n)) : notes.filter((_, i) => i !== at);
}

/**
 * Words shared in from another app, added as one more note (empty lines inside are kept as single
 * line breaks, so it stays one note). Throws when the notes would get too long, instead of cutting it off.
 */
export function addSharedNote(existing: string | null | undefined, words: string): string {
  const next = [...parseNotes(existing), { title: null, text: words.trim() }];
  if (!words.trim()) throw new Error('There are no words to keep as a note.');
  if (!notesFit(next)) throw new Error(`This journey's notes are full (${MAX_NOTES_TEXT.toLocaleString('en-IN')} characters). Remove a note first.`);
  return serializeNotes(next) ?? '';
}
