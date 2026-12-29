import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CoverPoint } from '../lib/coverLayout';
import { CoverCollage } from './CoverCollage';
import { CoverPhoto } from './CoverPhoto';
import { PictureText } from './PictureText';

const LOGO = require('../../assets/logo-mark.png');

export type StoryCardContent = {
  title: string;
  /** Place and dates, for example "Canada · 5–6 Dec 2026". */
  place: string;
  /** For example "3 moments · 10 photos". */
  line: string;
  /** The cover's pictures (1 to 5); none: the journey's illustration. */
  uris: string[];
  /** Where each picture sits in its frame. */
  points?: CoverPoint[];
  /** Illustration for a journey with no photos yet. */
  art: number;
};

type Props = StoryCardContent & {
  /** Width in points; the card is always 1200:630 (the shape chats show for links). */
  width: number;
  /** Called once every picture has loaded (or failed), so the card can be captured. */
  onReady?: () => void;
};

/**
 * The wide card a trip link shows in chats: the cover (one photo or the collage) with the trip's
 * name and dates over it, and the Wayfare mark. Drawn on the phone and saved as a picture.
 */
export function StoryCard({ title, place, line, uris, points, art, width, onReady }: Props) {
  const s = width / 600;
  const height = (width * 630) / 1200;
  const pending = useRef(Math.min(uris.length, 5));
  const fired = useRef(false);
  const settle = () => {
    pending.current -= 1;
    if (pending.current <= 0 && !fired.current) {
      fired.current = true;
      onReady?.();
    }
  };
  useEffect(() => {
    if (!uris.length && !fired.current) {
      fired.current = true;
      onReady?.();
    }
    // Only once per card: a new card is a new component (keyed by the caller).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: '#1b1218' }}>
      {uris.length >= 2 ? (
        <CoverCollage uris={uris} points={points} gap={3 * s} instant onSettled={settle} />
      ) : uris[0] ? (
        <CoverPhoto uri={uris[0]} point={points?.[0]} transition={0} onSettled={settle} />
      ) : (
        <Image source={art} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0.42)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 90 * s }} />
      <LinearGradient
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.86)']}
        locations={[0, 0.4, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '62%' }}
      />
      <View style={{ position: 'absolute', top: 18 * s, left: 22 * s, flexDirection: 'row', alignItems: 'center', gap: 6 * s }}>
        <Image source={LOGO} style={{ width: 26 * s, height: 15 * s }} tintColor="#ffffff" contentFit="contain" />
        <PictureText style={{ color: '#fff', fontWeight: '800', fontSize: 14 * s }}>Wayfare</PictureText>
      </View>
      <View style={{ position: 'absolute', left: 22 * s, right: 22 * s, bottom: 20 * s }}>
        {place ? (
          <PictureText style={{ color: '#ffffffe0', fontSize: 14 * s, marginBottom: 4 * s }} numberOfLines={1}>
            {place}
          </PictureText>
        ) : null}
        <PictureText style={{ color: '#fff', fontSize: 38 * s, lineHeight: 42 * s, fontWeight: '900', letterSpacing: -0.4 * s }} numberOfLines={2}>
          {title}
        </PictureText>
        {line ? (
          <PictureText style={{ color: '#ffffffcc', fontSize: 13 * s, marginTop: 6 * s }} numberOfLines={1}>
            {line}
          </PictureText>
        ) : null}
      </View>
    </View>
  );
}
