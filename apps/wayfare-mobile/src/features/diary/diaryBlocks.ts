/**
 * A diary page as blocks: runs of text, and photos where they were added (a photo is a line of its
 * own in the page's text, see photoLine). Pure, so it's unit-tested.
 */
import { photoLine, photoLineId, type Selection } from '../../lib/richText';

export type DiaryBlock =
  /**
   * Text: `start` is where it begins in the page's text. `lead` is put in front of anything typed
   * into it: "\n" for the empty box after a photo that ends the page (the box isn't in the text yet).
   */
  | { kind: 'text'; text: string; start: number; lead: string }
  | { kind: 'photo'; id: string; start: number };

export function diaryBlocks(body: string): DiaryBlock[] {
  const blocks: DiaryBlock[] = [];
  let offset = 0;
  let run: { lines: string[]; start: number } | null = null;
  const flush = () => {
    if (run) blocks.push({ kind: 'text', text: run.lines.join('\n'), start: run.start, lead: '' });
    run = null;
  };
  for (const line of body.split('\n')) {
    const id = photoLineId(line);
    if (id) {
      flush();
      blocks.push({ kind: 'photo', id, start: offset });
    } else {
      if (!run) run = { lines: [], start: offset };
      run.lines.push(line);
    }
    offset += line.length + 1;
  }
  flush();
  // A page that ends with a photo still gets a box under it to keep writing.
  if (blocks[blocks.length - 1]?.kind === 'photo') blocks.push({ kind: 'text', text: '', start: body.length, lead: '\n' });
  return blocks;
}

/** The page's text after one text block was edited. */
export function replaceBlockText(body: string, block: Extract<DiaryBlock, { kind: 'text' }>, text: string): string {
  if (block.lead && !text) return body;
  return body.slice(0, block.start) + block.lead + text + body.slice(block.start + block.text.length);
}

/** Where a block's own cursor is in the page's text. */
export function toPageSelection(block: Extract<DiaryBlock, { kind: 'text' }>, sel: Selection): Selection {
  const at = block.start + block.lead.length;
  return { start: at + sel.start, end: at + sel.end };
}

/** Which text block holds a place in the page's text, and the place inside that block. */
export function blockAt(blocks: DiaryBlock[], pos: number): { index: number; selection: Selection } | null {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind !== 'text') continue;
    const at = b.start + b.lead.length;
    const local = pos - at;
    if (local >= 0 && local <= b.text.length) return { index: i, selection: { start: local, end: local } };
    // The box after a closing photo: the cursor just after that photo lands at its start.
    if (b.lead && pos === b.start) return { index: i, selection: { start: 0, end: 0 } };
  }
  return null;
}

/**
 * Adds photos on the line after the one being written (on a blank line, in its place), and puts the
 * cursor on the line after them, so writing carries on under the photo.
 */
export function insertPhotos(body: string, cursor: number, ids: string[]): { text: string; cursor: number } {
  if (!ids.length) return { text: body, cursor };
  const at = Math.max(0, Math.min(cursor, body.length));
  const lineStart = body.lastIndexOf('\n', at - 1) + 1;
  const nl = body.indexOf('\n', at);
  const lineEnd = nl < 0 ? body.length : nl;
  const lines = ids.map(photoLine).join('\n');
  if (!body.slice(lineStart, lineEnd).trim()) {
    // A blank line: the photos take it, and the blank line moves under them for the next words.
    const text = body.slice(0, lineStart) + lines + '\n' + body.slice(lineStart);
    return { text, cursor: lineStart + lines.length + 1 };
  }
  const tail = body.slice(lineEnd);
  const text = body.slice(0, lineEnd) + '\n' + lines + (tail ? tail : '\n');
  return { text, cursor: lineEnd + 1 + lines.length + 1 };
}

const photoIndex = (lines: string[], id: string) => lines.findIndex(l => photoLineId(l) === id);

/** Whether a photo can move one line up (-1) or down (1). Never below the page's last, blank line. */
export function canMovePhoto(body: string, id: string, dir: -1 | 1): boolean {
  const lines = body.split('\n');
  const i = photoIndex(lines, id);
  if (i < 0) return false;
  const j = i + dir;
  if (j < 0 || j >= lines.length) return false;
  if (dir === 1 && j === lines.length - 1 && !lines[j].trim()) return false;
  return true;
}

/** Moves a photo one line (a paragraph) up or down. */
export function movePhoto(body: string, id: string, dir: -1 | 1): string {
  if (!canMovePhoto(body, id, dir)) return body;
  const lines = body.split('\n');
  const i = photoIndex(lines, id);
  [lines[i], lines[i + dir]] = [lines[i + dir], lines[i]];
  return lines.join('\n');
}

/** Takes a photo out of the page's text. */
export function removePhotoLine(body: string, id: string): string {
  const lines = body.split('\n');
  const i = photoIndex(lines, id);
  if (i < 0) return body;
  lines.splice(i, 1);
  return lines.join('\n');
}

/** Photo ids placed in the page, in order. */
export function photoIds(body: string): string[] {
  return body.split('\n').map(photoLineId).filter((x): x is string => Boolean(x));
}
