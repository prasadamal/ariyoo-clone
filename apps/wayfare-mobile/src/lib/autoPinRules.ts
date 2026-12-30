/**
 * When a new moment takes the phone's location by itself (pure; tested in __tests__/auto-pin.test.ts).
 * Only while you are on a journey of your own: its dates include today and it isn't marked complete.
 * The everyday journal, planned or finished journeys, journeys without dates and other people's
 * journeys (Trip Partners, crew) keep the pin as a tap.
 */
import { pinFitsMoment } from './fixTrust';
import { tripPhase } from './format';

export function autoPinApplies(input: {
  /** The setting (Settings › Privacy and security › Pin moments during journeys). */
  on: boolean;
  everyday: boolean;
  /** You own or edit the journey (not a Trip Partner or crew member). */
  canEdit: boolean;
  status: string | null | undefined;
  startsOn: string | null | undefined;
  endsOn: string | null | undefined;
  today?: Date;
}): boolean {
  if (!input.on || input.everyday || !input.canEdit) return false;
  if (input.status === 'completed') return false;
  return tripPhase(input.startsOn, input.endsOn, input.today ?? new Date()) === 'ongoing';
}

/**
 * Whether a place read at `fixedAt` belongs to a moment of the time `momentAt` (null: now). A moment put on an earlier day, or
 * one that takes the time of an old photo, happened somewhere else: it gets no place by itself, not even the name.
 */
export function autoPlaceFits(fixedAt: number, momentAt: string | null, now = Date.now()): boolean {
  return pinFitsMoment(fixedAt, momentAt ?? new Date(now).toISOString());
}

/** A moment worth a pin: it has something in it (an empty box gets no location reading). */
export function momentHasContent(d: { text: string; photos: number; voices: number; money: boolean }): boolean {
  return Boolean(d.text.trim() || d.photos || d.voices || d.money);
}

/** What stays in the box after a Save of `saved`: words typed while it was under way (it may wait for the place). */
export function wordsLeft(now: string, saved: string): string {
  if (now === saved) return '';
  return now.startsWith(saved) ? now.slice(saved.length).trimStart() : now;
}
