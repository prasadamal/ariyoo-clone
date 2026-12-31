import { Image } from 'expo-image';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../theme';

/**
 * Which day a run of moments belongs to ("Pre-trip · Fri 20 Nov", "Day 2 · Mon 23 Nov"): the Wayfare mark and the day on
 * the left, a thin line, and how many moments that day has on the right. (A pill looked like a button that did nothing.)
 */
export function DayHeading({ label, count }: { label: string; count: number }) {
  const { colors } = useAppTheme();
  const moments = `${count} ${count === 1 ? 'moment' : 'moments'}`;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={`${label}, ${moments}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 12 }}>
      <Image source={require('../../assets/logo-mark.png')} style={{ width: 22, height: 13 }} tintColor={colors.primary} contentFit="contain" />
      <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.primary, fontWeight: '700', fontSize: 15 }}>
        {label}
      </Text>
      <View style={{ flex: 1, minWidth: 12, height: 1, backgroundColor: colors.outlineVariant }} />
      <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{moments}</Text>
    </View>
  );
}
