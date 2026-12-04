import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';

const ROAD = require('../../../assets/covers/road.jpg');
const BEACH = require('../../../assets/covers/beach-cafe.jpg');
const MOUNTAINS = require('../../../assets/covers/mountains.jpg');

/**
 * Fills the space between the welcome words and the sign-in buttons with a glimpse of what goes in
 * Wayfare: three journeys as photo cards, one with a moment written on it. It takes whatever height
 * is free and hides itself on a short screen, so the buttons never move off the bottom.
 */
export function AuthHero() {
  const { colors } = useAppTheme();
  const [h, setH] = useState(0);
  // Card size follows the free space: bigger on tall phones, gone when there is no room.
  const card = Math.min(210, Math.max(0, h - 40) * 0.8);
  const show = card >= 120;
  const shadow = { shadowColor: '#2a1838', shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 7 };
  const frame = (rotate: string, dx: number, dy: number) => ({
    position: 'absolute' as const,
    width: card * 0.78,
    height: card,
    borderRadius: 18,
    padding: 6,
    backgroundColor: colors.surface,
    transform: [{ translateX: dx }, { translateY: dy }, { rotate }],
    ...shadow,
  });
  return (
    <View style={{ flex: 1, minHeight: 24, alignItems: 'center', justifyContent: 'center' }} onLayout={e => setH(e.nativeEvent.layout.height)} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {show ? (
        <View style={{ width: card * 1.9, height: card, alignItems: 'center', justifyContent: 'center' }}>
          <View style={frame('-9deg', -card * 0.5, card * 0.04)}>
            <Image source={BEACH} style={{ flex: 1, borderRadius: 13 }} contentFit="cover" />
          </View>
          <View style={frame('8deg', card * 0.5, card * 0.06)}>
            <Image source={MOUNTAINS} style={{ flex: 1, borderRadius: 13 }} contentFit="cover" />
          </View>
          <View style={frame('-1deg', 0, -card * 0.02)}>
            <Image source={ROAD} style={{ flex: 1, borderRadius: 13 }} contentFit="cover" />
            <View style={{ position: 'absolute', left: 14, right: 14, bottom: 14, borderRadius: 12, padding: 10, backgroundColor: 'rgba(255,255,255,0.94)', gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="map-marker" size={13} color={colors.primary} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }} numberOfLines={1}>
                  Day 3 · Spiti
                </Text>
              </View>
              <Text style={{ fontSize: 12, lineHeight: 16, color: '#2b2230' }} numberOfLines={2}>
                Chai at 4,000 m. No signal, no hurry.
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
