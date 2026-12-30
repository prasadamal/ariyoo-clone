/**
 * When a new moment takes the phone's location by itself (pure; tested in __tests__/auto-pin.test.ts).
 * Only while you are on a journey of your own: its dates include today and it isn't marked complete.
 * The everyday journal, planned or finished journeys, journeys without dates and other people's
 * journeys (Trip Partners, crew) keep the pin as a tap.
 */
import { tripPhase } from './format';

export function autoPinApplies(input: {
  /** The setting (Settings › Journal › Pin moments during journeys). */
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

/** A moment worth a pin: it has something in it (an empty box gets no location reading). */
export function momentHasContent(d: { text: string; photos: number; voices: number; money: boolean }): boolean {
  return Boolean(d.text.trim() || d.photos || d.voices || d.money);
}
