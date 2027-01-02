import { useEffect, useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBackOrHome } from '../../lib/goBack';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';
import { TRIP_BAR } from './tripBar';

/**
 * The top of the journey page: the arrow, close above the cover photo, and the journey's name once it has scrolled off
 * the cover. The page has no title bar of the phone's own, which would leave a wide gap; the strip above the arrow keeps
 * the clock readable.
 */
export function TripTopBar({ title, showName }: { title: string; showName: boolean }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(showName ? 1 : 0)).current;
  useEffect(() => {
    if (!showName) return fade.setValue(0);
    const run = Animated.timing(fade, { toValue: 1, duration: 140, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [showName, fade]);
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, paddingTop: insets.top, backgroundColor: colors.background }}>
      <View style={{ height: TRIP_BAR, flexDirection: 'row', alignItems: 'center', paddingLeft: 4, paddingRight: 16 }}>
        <Pressable onPress={goBackOrHome} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Icon name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        {showName ? (
          <Animated.View style={{ opacity: fade, flex: 1, marginLeft: 6 }}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.4} accessibilityRole="header" style={{ fontSize: 18, fontWeight: '700', color: colors.onSurface }}>
              {title}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}
