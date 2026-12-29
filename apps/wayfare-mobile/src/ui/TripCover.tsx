import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import type { CoverPoint } from '../lib/coverLayout';
import { CoverCollage } from './CoverCollage';
import { CoverPhoto } from './CoverPhoto';
import { GlassArea } from './Glass';
import { Icon } from './Icon';

type Props = {
  /** The cover photo (a file on this phone), if the journey has one. */
  uri?: string | null;
  /** The cover's pictures when it is a collage (2 to 5); takes the place of uri. */
  uris?: string[] | null;
  /** Where each picture sits in its frame (of the one photo: the first). */
  points?: CoverPoint[] | null;
  /** Given: a finger moves the pictures in their frames. */
  onMove?: (index: number, point: CoverPoint) => void;
  /** Fallback colours when there is no photo. */
  gradient: [string, string];
  /** An illustrated cover (bundled image) to use when there is no photo, before the colours. */
  art?: number;
  /** Total spent so far, for example "₹15,000". */
  spent?: string;
  style?: StyleProp<ViewStyle>;
  /** The cover holds glass controls: let Android blur the photo behind them (the journey page). */
  glass?: boolean;
  /**
   * Changing this redraws the photo from the cache. Home bumps it when you come back to it or close
   * All trips: Android can hand a tile's picture memory to the list underneath, which leaves the tile
   * black until the photo is drawn again.
   */
  imageKey?: string | number;
  children: ReactNode;
};

/**
 * The top of a journey card or page: the cover photo with a dark fade so white text stays readable,
 * or a colour gradient when there is no photo. The total spent is a small label in the corner.
 */
export function TripCover({ uri, uris, points, onMove, gradient, art, spent, style, glass, imageKey, children }: Props) {
  // A finger on the picture goes through the fade that lies over it.
  const fade = <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.15)', 'rgba(0,0,0,0.72)']} style={StyleSheet.absoluteFill} />;
  const background = uris && uris.length >= 2 ? (
    <>
      <CoverCollage uris={uris} points={points} onMove={onMove} imageKey={imageKey} />
      {fade}
    </>
  ) : uri ? (
    <>
      <CoverPhoto uri={uri} point={points?.[0]} onMove={onMove ? p => onMove(0, p) : undefined} imageKey={imageKey} />
      {fade}
    </>
  ) : art ? (
    <>
      <Image key={imageKey} source={art} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityElementsHidden />
      {fade}
    </>
  ) : (
    <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
  );
  if (glass) {
    return (
      <GlassArea background={background} style={[{ overflow: 'hidden' }, style]}>
        {children}
      </GlassArea>
    );
  }
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      {background}
      {children}
      {spent ? (
        <View
          accessibilityLabel={`${spent} spent`}
          style={{ position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}
        >
          <Icon name="wallet-outline" size={14} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{spent}</Text>
        </View>
      ) : null}
    </View>
  );
}
