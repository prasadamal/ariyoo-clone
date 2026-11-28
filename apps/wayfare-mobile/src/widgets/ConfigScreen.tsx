import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';
import type { WidgetConfigurationScreenProps } from 'react-native-android-widget';
import { tripStatus } from '../lib/tripList';
import { renderFor } from './redraw';
import { readSnapshot, savePick } from './widgetStore';
import type { WidgetTrip } from './widgetView';

const WORD = { ongoing: 'On the road', upcoming: 'Coming up', completed: 'Done' } as const;

/** Adding (or long-press → reconfiguring) a Wayfare widget: which journey should it show? */
export function WidgetConfigScreen({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const dark = useColorScheme() === 'dark';
  const [trips, setTrips] = useState<WidgetTrip[]>([]);
  useEffect(() => {
    readSnapshot().then(s => setTrips(s.trips)).catch(() => undefined);
  }, []);
  const choose = async (tripId: string | null) => {
    await savePick(widgetInfo.widgetId, tripId);
    renderWidget(await renderFor(widgetInfo));
    setResult('ok');
  };
  const fg = dark ? '#f5f3ff' : '#1c1917';
  const muted = dark ? '#a1a1aa' : '#6b6b72';
  const row = { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14, backgroundColor: dark ? '#27242d' : '#f4f0fa', marginBottom: 8 } as const;
  return (
    <View style={{ flex: 1, backgroundColor: dark ? '#141218' : '#ffffff', padding: 20, paddingTop: 48 }}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: fg }}>Which journey?</Text>
      <Text style={{ color: muted, marginTop: 4, marginBottom: 16 }}>The widget opens it with one tap.</Text>
      <ScrollView>
        <Pressable onPress={() => void choose(null)} style={row} accessibilityRole="button">
          <Text style={{ fontWeight: '700', color: fg }}>The journey I'm on</Text>
          <Text style={{ color: muted, fontSize: 12 }}>Changes by itself: on the road, else the next one</Text>
        </Pressable>
        {trips.map(t => (
          <Pressable key={t.id} onPress={() => void choose(t.id)} style={row} accessibilityRole="button">
            <Text style={{ fontWeight: '700', color: fg }} numberOfLines={1}>
              {t.title}
            </Text>
            <Text style={{ color: muted, fontSize: 12 }}>{WORD[tripStatus(t)]}</Text>
          </Pressable>
        ))}
        {!trips.length ? <Text style={{ color: muted, marginTop: 8 }}>Open Wayfare once so your journeys show here.</Text> : null}
      </ScrollView>
      <Pressable onPress={() => setResult('cancel')} style={{ padding: 14, alignItems: 'center' }} accessibilityRole="button">
        <Text style={{ color: '#6a01a3', fontWeight: '700' }}>Cancel</Text>
      </Pressable>
    </View>
  );
}
