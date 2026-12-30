import { useEffect, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { usePageDimensions } from '../lib/pageWidth';
import { Pill } from './Pill';

/** The height of a sideways row of pills at this text size. */
export const pillRowHeight = (fontScale: number) => Math.ceil(18 + 16 * Math.max(1, fontScale));

export type TabItem<T extends string> = { value: T; label: string; icon?: string };

/** Horizontally scrolling pill tabs (fits 5–7 sections on small phones). */
export function TabStrip<T extends string>({ tabs, value, onChange }: { tabs: TabItem<T>[]; value: T; onChange: (v: T) => void }) {
  // Narrower phones drop the icons so every tab fits without scrolling: five tabs with icons need
  // about 420 pt (at 390 pt the fifth, Plan, was cut off).
  const { width, fontScale } = usePageDimensions();
  const compact = width < (tabs.length >= 5 ? 420 : 380);
  // On a very narrow phone, or with large text, the row moves: the open tab is always in sight, whole.
  const row = useRef<ScrollView>(null);
  const rowWidth = useRef(0);
  const at = useRef(0);
  const places = useRef(new Map<T, { x: number; width: number }>());
  const show = (animated: boolean) => {
    const tab = places.current.get(value);
    if (!tab || !rowWidth.current) return;
    if (tab.x + tab.width > at.current + rowWidth.current) row.current?.scrollTo({ x: tab.x + tab.width - rowWidth.current + 2, animated });
    else if (tab.x < at.current) row.current?.scrollTo({ x: Math.max(0, tab.x - 32), animated });
  };
  const latest = useRef(show);
  latest.current = show;
  useEffect(() => latest.current(true), [value]);
  return (
    // A set height keeps the sideways row from stretching inside the page on Android. It grows with the
    // phone's text size: at a large one, the bottom of every label was cut off.
    <View style={{ height: pillRowHeight(fontScale) }}>
      {/* "handled": a tab tapped while the keyboard is open opens at once; otherwise that tap only closed the keyboard. */}
      <ScrollView
        ref={row}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={e => { at.current = e.nativeEvent.contentOffset.x; }}
        onLayout={e => {
          rowWidth.current = e.nativeEvent.layout.width;
          show(false);
        }}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: width < 340 ? 4 : compact ? 6 : 8, paddingVertical: 4 }}
      >
        {tabs.map(t => (
          <View
            key={t.value}
            onLayout={e => {
              places.current.set(t.value, { x: e.nativeEvent.layout.x, width: e.nativeEvent.layout.width });
              if (t.value === value) show(false);
            }}
          >
            <Pill label={t.label} icon={compact ? undefined : t.icon} selected={value === t.value} onPress={() => onChange(t.value)} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
