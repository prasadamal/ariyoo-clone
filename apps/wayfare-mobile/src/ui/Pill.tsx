import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../theme';
import { withAlpha } from './Glass';
import { Icon } from './Icon';

type Props = {
  label: string;
  icon?: string;
  color?: string;
  background?: string;
  onPress?: () => void;
  selected?: boolean;
  /** Only the icon shows; the label is read out. */
  iconOnly?: boolean;
  /** A quieter pill: a fine edge, and a light tint when chosen (the days, next to the tabs above them). */
  soft?: boolean;
  /** Read out instead of the label. */
  spoken?: string;
};

export function Pill({ label, icon, color, background, onPress, selected, iconOnly, soft, spoken }: Props) {
  const { colors } = useAppTheme();
  const fg = selected ? (soft ? colors.onPrimaryContainer : colors.onPrimary) : color ?? colors.onSurfaceVariant;
  const bg = selected ? (soft ? colors.primaryContainer : colors.primary) : background ?? (soft ? 'transparent' : colors.surfaceVariant);
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
        backgroundColor: bg,
        ...(soft ? { borderWidth: 1, borderColor: selected ? withAlpha(colors.primary, 0.35) : colors.outline } : null),
        alignSelf: 'flex-start',
      }}
    >
      {icon ? <Icon name={icon} size={iconOnly ? 15 : 14} color={fg} /> : null}
      {iconOnly ? null : <Text style={{ color: fg, fontSize: soft ? 13 : 12, fontWeight: soft && selected ? '700' : '600' }}>{label}</Text>}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken ?? (iconOnly ? label : undefined)} accessibilityState={{ selected: !!selected }} hitSlop={{ top: 9, bottom: 9, left: 4, right: 4 }}>
      {body}
    </Pressable>
  );
}
