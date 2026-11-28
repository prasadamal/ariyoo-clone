import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { renderFor } from './redraw';
import { savePick } from './widgetStore';

/** Runs in the background when Android adds, updates, resizes or removes a Wayfare widget. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(await renderFor(props.widgetInfo));
      break;
    case 'WIDGET_DELETED':
      await savePick(props.widgetInfo.widgetId, null).catch(() => undefined);
      break;
    default:
      break;
  }
}
