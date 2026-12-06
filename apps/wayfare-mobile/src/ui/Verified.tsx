import { Alert, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';

/** The words behind the check mark, in one place. */
export const VERIFIED_HELP =
  'A check mark means your phone’s GPS was there at the time: a moment you pinned on the spot, or a route you recorded. Fake-location apps don’t count.\n\n' +
  'Journeys you add later from memory count everywhere too (places, badges, your year). They just don’t get the check, because nothing can prove where a phone was in the past.\n\n' +
  'To get the check on your next journey, tap the pin in a moment when you’re there, or record the route.';

export function explainVerified() {
  Alert.alert('Verified with GPS', VERIFIED_HELP);
}

/** A small check after a place's name. */
export function VerifiedMark({ size = 14, color }: { size?: number; color?: string }) {
  const { colors } = useAppTheme();
  return (
    <View accessible accessibilityLabel="verified with GPS">
      <Icon name="check-decagram" size={size} color={color ?? colors.primary} />
    </View>
  );
}

/** "✓ = seen by your phone's GPS · What's this?" line under a list of places. */
export function VerifiedLegend({ count, total, noun, color }: { count: number; total: number; noun: string; color?: string }) {
  const { colors } = useAppTheme();
  const c = color ?? colors.muted;
  if (!total) return null;
  return (
    <Pressable onPress={explainVerified} accessibilityRole="button" accessibilityHint="Explains what verified means" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 }}>
      <Icon name="check-decagram" size={14} color={color ?? colors.primary} />
      <Text style={{ color: c, fontSize: 12, flex: 1 }}>
        {count} of {total} {noun} verified with GPS · <Text style={{ color: c, fontSize: 12, textDecorationLine: 'underline' }}>What&apos;s this?</Text>
      </Text>
    </Pressable>
  );
}
