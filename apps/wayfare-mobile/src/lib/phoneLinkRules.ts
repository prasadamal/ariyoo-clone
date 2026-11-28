// Plain rules for the calendar and contacts helpers (tested; no native code here).

export type CalendarTrip = { title: string; starts_on: string | null; ends_on: string | null; destination?: string | null; notes?: string | null };

/** The all-day calendar event for a journey (the end is the day after its last day). Null without a start date. */
export function calendarEventFor(trip: CalendarTrip) {
  if (!trip.starts_on) return null;
  const start = new Date(`${trip.starts_on}T00:00:00`);
  const last = new Date(`${(trip.ends_on ?? trip.starts_on) < trip.starts_on ? trip.starts_on : trip.ends_on ?? trip.starts_on}T00:00:00`);
  const end = new Date(last);
  end.setDate(end.getDate() + 1);
  return {
    title: trip.title.trim() || 'Journey',
    startDate: start,
    endDate: end,
    allDay: true,
    location: trip.destination?.trim() || undefined,
    notes: trip.ends_on ? 'Planned in Wayfare' : 'Planned in Wayfare (no end date yet)',
  };
}

/** Adds a picked name to the comma-separated companions, once, within the field's length. */
export function addCompanion(current: string, name: string, maxLength = 200): string {
  const clean = name.trim();
  const list = current.split(',').map(s => s.trim()).filter(Boolean);
  if (!clean || list.some(n => n.toLowerCase() === clean.toLowerCase())) return list.join(', ');
  const next = [...list, clean].join(', ');
  return next.length > maxLength ? list.join(', ') : next;
}
