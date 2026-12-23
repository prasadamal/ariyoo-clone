// iPhone home-screen / Lock Screen widget: what each day's entry shows (pure, tested). The content is
// Android's journey widget's (src/widgets/widgetView.ts), so both phones say the same thing.
import { tripWidgetView, widgetLink, type WidgetSnapshot } from '../widgets/widgetView';

export type IosTripWidgetProps = {
  label: string;
  big: string;
  caption: string;
  title: string;
  /** One line for the Lock Screen's inline spot above the clock. */
  inline: string;
  url: string;
  momentUrl: string;
  recordUrl: string;
  packUrl: string;
};

export function iosWidgetProps(snap: WidgetSnapshot, day: Date): IosTripWidgetProps {
  const v = tripWidgetView(snap, null, day);
  const count = [v.big, v.caption].filter(Boolean).join(' ');
  return {
    label: v.label,
    big: v.big,
    caption: v.caption,
    title: v.title,
    inline: v.tripId ? (count ? `${count} · ${v.title}` : v.title) : 'Wayfare · plan a journey',
    url: v.tripId ? widgetLink('trip', { tripId: v.tripId }) : widgetLink('journey'),
    momentUrl: widgetLink('moment'),
    recordUrl: widgetLink('record'),
    packUrl: widgetLink('notes'),
  };
}

/**
 * Today's entry and one for each of the next `days` midnights, so "Day 3 of 7" and "12 days to go"
 * move on by themselves even when Wayfare isn't opened. Days that look the same are left out.
 */
export function iosWidgetTimeline(snap: WidgetSnapshot, now: Date, days = 7): { date: Date; props: IosTripWidgetProps }[] {
  const entries: { date: Date; props: IosTripWidgetProps }[] = [{ date: now, props: iosWidgetProps(snap, now) }];
  for (let i = 1; i <= days; i++) {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const props = iosWidgetProps(snap, midnight);
    if (JSON.stringify(props) !== JSON.stringify(entries[entries.length - 1].props)) entries.push({ date: midnight, props });
  }
  return entries;
}
