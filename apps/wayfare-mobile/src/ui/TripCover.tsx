import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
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
  /** The page lays its own shade under its words (the journey page), so the rest of the photo stays clear. */
  ownShade?: boolean;
  /** Something is being done to the cover: "Adding the photo…". */
  busy?: string | null;
  children: ReactNode;
};

/**
 * The top of a journey card or page: the cover photo with a dark fade so white text stays readable,
 * or a colour gradient when there is no photo. The total spent is a small label in the corner.
 */
export function TripCover({ uri, uris, points, onMove, gradient, art, spent, style, glass, imageKey, ownShade, busy, children }: Props) {
  // Pictures that can't be shown (no signal, and never seen on this phone): the drawn cover instead of a dark box.
  const [failed, setFailed] = useState<{ of: string; uris: string[] }>({ of: '', uris: [] });
  const shown = uris && uris.length >= 2 ? uris : uri ? [uri] : [];
  const these = `${imageKey ?? ''}|${shown.join('|')}`;
  const gone = shown.length > 0 && failed.of === these && shown.every(u => failed.uris.includes(u));
  const onFailed = (u: string) => setFailed(was => ({ of: these, uris: was.of === these ? [...was.uris, u] : [u] }));
  // A finger on the picture goes through the fade that lies over it.
  const fade = ownShade ? null : <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.15)', 'rgba(0,0,0,0.72)']} style={StyleSheet.absoluteFill} />;
  const background = !gone && shown.length >= 2 ? (
    <>
      <CoverCollage uris={shown} points={points} onMove={onMove} imageKey={imageKey} onFailed={onFailed} />
      {fade}
    </>
  ) : !gone && shown.length ? (
    <>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <CoverPhoto uri={shown[0]} point={points?.[0]} onMove={onMove ? p => onMove(0, p) : undefined} imageKey={imageKey} onFailed={onFailed} />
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
  const working = busy ? (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <View accessibilityRole="progressbar" accessibilityLabel={busy} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 }}>
        <ActivityIndicator size="small" color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '700' }}>{busy}</Text>
      </View>
    </View>
  ) : null;
  if (glass) {
    return (
      <GlassArea background={background} style={[{ overflow: 'hidden' }, style]}>
        {children}
        {working}
      </GlassArea>
    );
  }
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      {background}
      {children}
      {working}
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
