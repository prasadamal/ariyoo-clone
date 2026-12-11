/**
 * A journey's notes (Wi-Fi password, hotel address, check-in…), kept in the journey's existing
 * `notes` text so they back up and sync like before, with no new table.
 *
 * Stored as plain text: one note per block, blocks separated by an empty line, and a note's first
 * line "Title: text". Notes written before (free text, or shared in from another app) read as notes
 * without a title, so nothing already saved is lost.
 */

export type TripNote = { title: string | null; text: string };

/** The most a journey's notes may hold in total (the same limit as before). */
export const MAX_NOTES_TEXT = 20000;
export const MAX_NOTE_TITLE = 40;

/** Kinds offered as chips when adding a note; each fills the title. */
export const NOTE_KINDS = ['Wi-Fi password', 'Address', 'Check-in', 'Phone', 'Other'] as const;

const TITLE_LINE = /^([^:\n/]{1,40}):[ \t]*(.*)$/;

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
      // "https://…" is a link, not a title; "Title:" with nothing after keeps the next lines as its text.
      if (m && !m[2].startsWith('//')) {
        const body = [m[2], ...rest].join('\n').trim();
        if (body) return { title: m[1].trim(), text: body };
      }
      return { title: null, text: block };
    });
}

/** One note as stored: its text loses empty lines inside it (an empty line starts the next note). */
function noteBlock(n: TripNote): string {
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
