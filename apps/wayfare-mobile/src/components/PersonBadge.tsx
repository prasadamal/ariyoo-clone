import { Pressable, Text } from 'react-native';
import { PARTNER_TONES, PARTNER_TONES_DARK, type PersonFace } from '../lib/partnerFaces';
import { useAppTheme } from '../theme';

/**
 * A person in a shared journey, as a small round badge: their initials in a colour of their own (a soft
 * tint, the initials in its deep shade, a fine ring). Tapping it says who it is.
 */
export function PersonBadge({ face, size = 26, onPress }: { face: PersonFace; size?: number; onPress?: () => void }) {
  const { dark } = useAppTheme();
  const tones = dark ? PARTNER_TONES_DARK : PARTNER_TONES;
  const tone = tones[face.tone] ?? tones[0];
  const long = face.initials.length > 1;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={face.username ? `${face.name}, @${face.username}` : face.name}
      hitSlop={8}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tone.background,
        borderWidth: 1.5,
        borderColor: tone.ring,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        allowFontScaling={false}
        style={{ color: tone.text, fontWeight: '700', fontSize: Math.round(size * (long ? 0.36 : 0.44)), letterSpacing: 0.3 }}
      >
        {face.initials}
      </Text>
    </Pressable>
  );
}
