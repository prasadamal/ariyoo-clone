import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { ICON_ADD_MOMENT, ICON_MOMENTS, ICON_NOTES, ICON_RECORD } from './widgetIcons';
import { type TripWidgetView, widgetLink } from './widgetView';

const BRAND = '#6a01a3' as const;
const BRAND_DEEP = '#3b0764' as const;

/** 2×2: the journey you're on (Day 3 of 6) or the countdown to the next one. Tap opens it. */
export function TripWidget({ view, mark }: { view: TripWidgetView; mark: string | null }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: view.tripId ? widgetLink('trip', { tripId: view.tripId, mark }) : widgetLink('journey', { mark }) }}
      accessibilityLabel={view.tripId ? `${view.title}, ${view.big} ${view.caption}` : 'Start a journey in Wayfare'}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        borderRadius: 22,
        padding: 14,
        justifyContent: 'space-between',
        backgroundGradient: { from: BRAND, to: BRAND_DEEP, orientation: 'TL_BR' },
      }}
    >
      <TextWidget text={view.label} style={{ fontSize: 11, color: '#e9d5ff', fontWeight: '700', letterSpacing: 0.08 }} />
      <FlexWidget style={{ flexDirection: 'column' }}>
        <TextWidget text={view.big} style={{ fontSize: 30, color: '#ffffff', fontWeight: '900' }} />
        {view.caption ? <TextWidget text={view.caption} style={{ fontSize: 12, color: '#f3e8ff' }} /> : null}
      </FlexWidget>
      <TextWidget text={view.title} maxLines={2} truncate="END" style={{ fontSize: 14, color: '#ffffff', fontWeight: '700' }} />
    </FlexWidget>
  );
}

function Action({ label, icon, uri }: { label: string; icon: string; uri: string }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      accessibilityLabel={label}
      style={{ flex: 1, height: 'match_parent', margin: 4, borderRadius: 20, backgroundColor: '#ffffff1f', alignItems: 'center', justifyContent: 'center' }}
    >
      <SvgWidget svg={icon} style={{ height: 48, width: 48 }} />
      <TextWidget text={label} style={{ fontSize: 12, color: '#ffffff', fontWeight: '700', marginTop: 6 }} />
    </FlexWidget>
  );
}

/** 4×2 (stretches to 4×4): the journey's name and four buttons: Add moment, Moments, Notes, Record. */
export function ActionsWidget({ view, mark }: { view: TripWidgetView; mark: string | null }) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        borderRadius: 24,
        padding: 10,
        flexDirection: 'column',
        backgroundGradient: { from: BRAND, to: BRAND_DEEP, orientation: 'TL_BR' },
      }}
    >
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: view.tripId ? widgetLink('trip', { tripId: view.tripId, mark }) : widgetLink('journey', { mark }) }}
        style={{ width: 'match_parent', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 6, paddingBottom: 6 }}
      >
        <TextWidget text={view.title} maxLines={1} truncate="END" style={{ fontSize: 15, color: '#ffffff', fontWeight: '800' }} />
        <TextWidget text={view.tripId ? `${view.big} ${view.caption}`.trim() : ''} style={{ fontSize: 12, color: '#e9d5ff' }} />
      </FlexWidget>
      <FlexWidget style={{ flex: 1, width: 'match_parent', flexDirection: 'row' }}>
        <Action label="Add moment" icon={ICON_ADD_MOMENT} uri={widgetLink('moment', { mark })} />
        <Action label="Moments" icon={ICON_MOMENTS} uri={widgetLink('moments', { mark })} />
      </FlexWidget>
      <FlexWidget style={{ flex: 1, width: 'match_parent', flexDirection: 'row' }}>
        <Action label="Notes" icon={ICON_NOTES} uri={widgetLink('notes', { mark })} />
        <Action label="Voice note" icon={ICON_RECORD} uri={widgetLink('record', { mark })} />
      </FlexWidget>
    </FlexWidget>
  );
}
