import { Platform } from 'react-native';
import type { Widget } from 'expo-widgets';
import { EMPTY_SNAPSHOT, type WidgetSnapshot } from '../widgets/widgetView';
import { iosWidgetTimeline, type IosTripWidgetProps } from './iosWidgetRules';

/**
 * iPhone: hands the journey widget its next week of entries (Android draws its widgets in
 * src/widgets/redraw.tsx). Never throws: a widget is a courtesy and must not break saving.
 */
export async function updateIosWidgets(snap: WidgetSnapshot | null): Promise<void> {
  if (Platform.OS !== 'ios') return;
  try {
    const widget = (require('../ios/TripWidget') as { default: Widget<IosTripWidgetProps> }).default;
    widget.updateTimeline(iosWidgetTimeline(snap ?? EMPTY_SNAPSHOT, new Date()));
  } catch {
    // No widget support on this phone or build.
  }
}
