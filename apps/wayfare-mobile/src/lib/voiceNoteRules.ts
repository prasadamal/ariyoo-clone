/** The voice note bubble's small rules (src/components/EntryVoiceNotes.tsx): pure, unit-tested. */

/** "0:07", "1:42": a clip's length or how far it has played. */
export function clipTime(seconds: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The speeds a tap on the speed chip steps through. */
export const SPEEDS = [1, 1.5, 2] as const;
export function nextSpeed(rate: number): number {
  const i = SPEEDS.findIndex(r => r === rate);
  return SPEEDS[(i + 1) % SPEEDS.length];
}

/**
 * Bar heights (0.25–1) for the drawn waveform. There are no real loudness readings, so the
 * shape is worked out from the clip's id: the same clip always looks the same.
 */
export function waveBars(id: string, count = 28): number[] {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) ^ i;
    const r = ((h >>> 0) % 1000) / 1000;
    // A gentle swell in the middle, so it reads as speech rather than noise.
    const swell = 0.55 + 0.45 * Math.sin((Math.PI * (i + 0.5)) / count);
    out.push(Math.round(Math.max(0.25, Math.min(1, swell * (0.45 + 0.55 * r))) * 100) / 100);
  }
  return out;
}

/**
 * Which written-out words go under which clip. A moment's text keeps its voice lines in order;
 * when there is one line per clip (or one clip), each bubble gets its own. Otherwise they can't be
 * matched for sure, so they're shown together under the clips.
 */
export function transcriptsFor(clipCount: number, said: readonly string[]): { perClip: (string | null)[]; extra: string[] } {
  if (!clipCount) return { perClip: [], extra: [...said] };
  if (clipCount === 1) return { perClip: [said.length ? said.join(' ') : null], extra: [] };
  if (said.length === clipCount) return { perClip: [...said], extra: [] };
  return { perClip: Array(clipCount).fill(null), extra: [...said] };
}
