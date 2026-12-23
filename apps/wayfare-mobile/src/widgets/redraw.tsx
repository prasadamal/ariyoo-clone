import { requestWidgetUpdate, type WidgetInfo } from 'react-native-android-widget';
import { currentMark } from '../lib/launchMark';
import { ActionsWidget, TripWidget } from './WayfareWidgets';
import { readPicks, readSnapshot } from './widgetStore';
import { tripWidgetView } from './widgetView';

export const TRIP_WIDGET = 'WayfareTrip';
export const ACTIONS_WIDGET = 'WayfareActions';

/** Draws one widget from the saved snapshot. */
export async function renderFor(info: Pick<WidgetInfo, 'widgetName' | 'widgetId'>) {
  const [snap, picks, mark] = await Promise.all([readSnapshot(), readPicks(), currentMark()]);
  const view = tripWidgetView(snap, picks[String(info.widgetId)] ?? null);
  return info.widgetName === ACTIONS_WIDGET ? <ActionsWidget view={view} mark={mark} /> : <TripWidget view={view} mark={mark} />;
}

export async function redrawWidgets() {
  await Promise.all([
    requestWidgetUpdate({ widgetName: TRIP_WIDGET, renderWidget: info => renderFor(info) }),
    requestWidgetUpdate({ widgetName: ACTIONS_WIDGET, renderWidget: info => renderFor(info) }),
  ]);
}
