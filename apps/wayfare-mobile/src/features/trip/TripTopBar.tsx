import { useEffect, useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBackOrHome } from '../../lib/goBack';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';
import { TRIP_BAR, type TripBar } from './tripBar';

/**
 * The top of the journey page. The page has no title bar of the phone's own: the arrow lies on the cover photo, and this
 * bar slides in once the cover has scrolled away. A strip in the page's colour keeps the clock readable.
 */
export function TripTopBar({ title, show }: { title: string; show: TripBar }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const open = show !== 'cover';
  const fade = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    if (!open) return fade.setValue(0);
    const run = Animated.timing(fade, { toValue: 1, duration: 140, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [open, fade]);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 }}>
      <View pointerEvents="none" style={{ height: insets.top, backgroundColor: colors.background }} />
      {open ? (
        <Animated.View style={{ opacity: fade, height: TRIP_BAR, flexDirection: 'row', alignItems: 'center', paddingLeft: 4, paddingRight: 16, backgroundColor: colors.background }}>
          <Pressable onPress={goBackOrHome} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Icon name="arrow-left" size={24} color={colors.onSurface} />
          </Pressable>
          {show === 'name' ? (
            <Text numberOfLines={1} maxFontSizeMultiplier={1.4} accessibilityRole="header" style={{ flex: 1, marginLeft: 6, fontSize: 18, fontWeight: '700', color: colors.onSurface }}>
              {title}
            </Text>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}
