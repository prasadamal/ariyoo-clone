import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Pill } from './Pill';

export type TabItem<T extends string> = { value: T; label: string; icon?: string };

/** Horizontally scrolling pill tabs (fits 5–7 sections on small phones). */
export function TabStrip<T extends string>({ tabs, value, onChange }: { tabs: TabItem<T>[]; value: T; onChange: (v: T) => void }) {
  // Narrower phones drop the icons so every tab fits without scrolling: five tabs with icons need
  // about 420 pt (at 390 pt the fifth, Plan, was cut off).
  const { width, fontScale } = useWindowDimensions();
  const compact = width < (tabs.length >= 5 ? 420 : 380);
  return (
    // A set height keeps the sideways row from stretching inside the page on Android. It grows with the
    // phone's text size: at a large one, the bottom of every label was cut off.
    <View style={{ height: Math.ceil(18 + 16 * Math.max(1, fontScale)) }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: compact ? 6 : 8, paddingVertical: 4 }}>
        {tabs.map(t => (
          <Pill key={t.value} label={t.label} icon={compact ? undefined : t.icon} selected={value === t.value} onPress={() => onChange(t.value)} />
        ))}
      </ScrollView>
    </View>
  );
}
