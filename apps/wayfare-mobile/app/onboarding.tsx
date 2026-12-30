import { Kalam_700Bold, useFonts } from '@expo-google-fonts/kalam';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ReactNode } from 'react';
import { FlatList, Image, Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { completeOnboarding } from '../src/lib/onboarding';
import { usePageDimensions } from '../src/lib/pageWidth';
import { Icon } from '../src/ui/Icon';
import { FromAriyoo } from '../src/ui/FromAriyoo';
import { PictureText } from '../src/ui/PictureText';

/**
 * The welcome: three screens, each showing the real thing small, the way it looks in the app.
 * 1. A journey (cover, day count, a moment written with no signal), 2. the diary (a page with a
 * photo where it was written and the day's mood), 3. Year in travel (the card you get, with the
 * mood calendar and places behind it). One handwritten note each keeps it personal.
 */
const PAPER = '#fbf6ea';
const INK = '#2f2530';
const BODY = '#5f5246';
const PURPLE = '#6a01a3';
const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' });
const shadow = { shadowColor: '#3b2a1a', shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 };

/** The tallest picture, before it is made to fit the page. */
const PICTURE = 370;

const LOGO = require('../assets/logo-mark.png');
const ROAD = require('../assets/covers/road.jpg');
const LAKE = require('../assets/covers/beach-cafe.jpg');

/** A note written in the margin, with a hand-drawn arrow pointing at what it's about. */
function Note({ text, font, arrow, style }: { text: string; font?: string; arrow: 'up-left' | 'up-right' | 'down-right'; style: object }) {
  const d = {
    'up-left': ['M40 26 C 28 28, 12 22, 8 6', 'M3 12 L8 4 L14 10'],
    'up-right': ['M6 26 C 18 28, 34 22, 38 6', 'M32 10 L38 4 L43 12'],
    'down-right': ['M6 6 C 18 4, 34 10, 38 26', 'M31 22 L38 28 L43 20'],
  }[arrow];
  const svg = (
    <Svg width={48} height={32} viewBox="0 0 48 32">
      <Path d={d[0]} stroke={PURPLE} strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <Path d={d[1]} stroke={PURPLE} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
  // A fixed space at each end: from Android 15 on, a line also needs room for ink that leans over its edge, as this
  // handwriting does. Without that room it lost its last word ("no signal? still").
  const label = <PictureText style={{ fontFamily: font, fontWeight: font ? undefined : '700', color: PURPLE, fontSize: 17, lineHeight: 21, transform: [{ rotate: '-3deg' }] }}>{`\u00a0${text}\u00a0`}</PictureText>;
  return (
    <View style={[{ position: 'absolute', flexDirection: 'row', alignItems: arrow === 'down-right' ? 'flex-start' : 'flex-end', gap: 2 }, style]}>
      {arrow === 'up-left' ? (
        <>
          {svg}
          {label}
        </>
      ) : (
        <>
          {label}
          {svg}
        </>
      )}
    </View>
  );
}

/** 1. A journey on the road, as its tile looks on Journeys, with a moment written on the way. */
function JourneyArt({ hand }: { hand?: string }) {
  return (
    <View style={{ width: 320, height: 350 }}>
      <View style={{ width: 300, height: 196, borderRadius: 24, overflow: 'hidden', ...shadow }}>
        <Image source={ROAD} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" />
        <LinearGradient colors={['#00000000', '#00000099']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 }} />
        <View style={{ position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#00000059', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#4ade80' }} />
          <PictureText style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>On the road</PictureText>
        </View>
        <View style={{ position: 'absolute', top: 10, right: 14, alignItems: 'flex-end' }}>
          <PictureText style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>Day 3</PictureText>
          <PictureText style={{ color: '#ffffffd9', fontSize: 12, fontWeight: '700', marginTop: -2 }}>of 6</PictureText>
        </View>
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 14 }}>
          <PictureText style={{ color: '#fff', fontSize: 22, fontWeight: '900' }}>Spiti with the gang</PictureText>
          <PictureText style={{ color: '#ffffffd9', fontSize: 12, fontWeight: '600', marginTop: 2 }}>14 moments · 52 photos · 312 km</PictureText>
        </View>
      </View>
      <View style={{ position: 'absolute', right: -4, top: 166, width: 214, backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 6, transform: [{ rotate: '2deg' }], ...shadow }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <PictureText style={{ fontWeight: '800', color: INK, fontSize: 13 }}>7:40 am · Kaza</PictureText>
          <View style={{ backgroundColor: '#e7f0ff', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 }}>
            <PictureText style={{ fontSize: 12, color: '#1d4ed8', fontWeight: '700' }}>🥶 Cold</PictureText>
          </View>
        </View>
        <PictureText style={{ color: INK, fontSize: 14, lineHeight: 20 }}>Chai at the dhaba before the climb. Fingers frozen, views unreal.</PictureText>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={{ backgroundColor: '#fff1e2', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 }}>
            <PictureText style={{ fontSize: 12, color: '#a2560c', fontWeight: '700' }}>₹40</PictureText>
          </View>
          <View style={{ backgroundColor: '#f3e8fb', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon name="signal-off" size={11} color={PURPLE} />
            <PictureText style={{ fontSize: 12, color: PURPLE, fontWeight: '700' }}>Saved offline</PictureText>
          </View>
        </View>
      </View>
      <Note text="no signal? still saved" font={hand} arrow="up-right" style={{ left: 0, top: 310 }} />
    </View>
  );
}

/** 2. Today's diary page: a photo in the middle of the writing, and the day's mood. */
function DiaryArt({ hand }: { hand?: string }) {
  const ink = '#3f0263';
  const faint = '#a688bd';
  const rule = '#eadcf4';
  const line = (t: string) => (
    <View style={{ borderBottomWidth: 1, borderBottomColor: rule, paddingVertical: 3 }}>
      <PictureText style={{ fontFamily: serif, color: ink, fontSize: 15 }} numberOfLines={1}>
        {t}
      </PictureText>
    </View>
  );
  return (
    <View style={{ width: 320, height: 330, alignItems: 'flex-end' }}>
      <View style={{ width: 270, backgroundColor: '#f6effb', borderRadius: 22, overflow: 'hidden', transform: [{ rotate: '-1.5deg' }], ...shadow }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12 }}>
          <PictureText style={{ fontFamily: serif, color: ink, fontSize: 30, fontWeight: '800' }}>14</PictureText>
          <View style={{ flex: 1 }}>
            <PictureText style={{ fontFamily: serif, color: ink, fontSize: 13, fontWeight: '700' }}>Friday</PictureText>
            <PictureText style={{ fontFamily: serif, color: faint, fontSize: 12 }}>November 2026</PictureText>
          </View>
          <PictureText style={{ fontSize: 22 }}>😌</PictureText>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 6 }}>
          {line('Long walk by the lake after work.')}
          <Image source={LAKE} style={{ width: '100%', height: 104, borderRadius: 12, marginVertical: 8 }} resizeMode="cover" />
          {line('Chai with Amma on the terrace.')}
          {line('A quiet, good day.')}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10, marginTop: 6, borderTopWidth: 1, borderTopColor: '#00000010' }}>
          <Icon name="image-plus" size={18} color={faint} />
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: rule, alignItems: 'center', justifyContent: 'center' }}>
            <PictureText style={{ fontSize: 14 }}>😌</PictureText>
          </View>
          <Icon name="format-color-text" size={18} color={faint} />
          <View style={{ flex: 1 }} />
          <PictureText style={{ fontFamily: serif, color: faint, fontSize: 11 }}>18 words</PictureText>
        </View>
      </View>
      <Note text="photo right where you wrote it" font={hand} arrow="up-right" style={{ left: -4, top: 300 }} />
    </View>
  );
}

/** 3. Year in travel: the card you share, with your mood calendar and places behind it. */
function WrappedArt({ hand }: { hand?: string }) {
  const moods = ['😊', '😌', '', '😴', '😊', '🥹', '😌', '😮', '', '😊', '🔥', '😌', '😊', '😅'];
  const stat = (v: string, l: string) => (
    <View style={{ width: '50%', paddingVertical: 5 }}>
      <PictureText style={{ color: '#fff', fontSize: 18, fontWeight: '900' }} numberOfLines={1}>{v}</PictureText>
      <PictureText style={{ color: '#ffffffc0', fontSize: 11 }} numberOfLines={1}>{l}</PictureText>
    </View>
  );
  return (
    <View style={{ width: 320, height: 370, alignItems: 'center' }}>
      {/* Behind, left: a month of moods. */}
      <View style={{ position: 'absolute', left: -22, top: 70, width: 150, backgroundColor: '#fff', borderRadius: 18, padding: 12, transform: [{ rotate: '-10deg' }], ...shadow }}>
        <PictureText style={{ fontWeight: '800', color: INK, fontSize: 12, marginBottom: 6 }}>October</PictureText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {moods.map((m, i) => (
            <View key={i} style={{ width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}>
              <PictureText style={{ fontSize: 12 }}>{m || '·'}</PictureText>
            </View>
          ))}
        </View>
      </View>
      {/* Behind, right: places. */}
      <View style={{ position: 'absolute', right: -22, top: 56, width: 150, backgroundColor: '#fff', borderRadius: 18, padding: 12, transform: [{ rotate: '9deg' }], ...shadow }}>
        <PictureText style={{ fontWeight: '800', color: INK, fontSize: 12, textAlign: 'right' }}>Places</PictureText>
        <PictureText style={{ fontSize: 20, marginTop: 4, letterSpacing: 2, textAlign: 'right' }}>🇮🇳 🇳🇵 🇧🇹</PictureText>
        <PictureText style={{ color: BODY, fontSize: 12, marginTop: 4, textAlign: 'right' }}>3 countries{'\n'}9 states</PictureText>
      </View>
      {/* In front: the year card. */}
      <View style={{ marginTop: 6, width: 206, borderRadius: 24, overflow: 'hidden', ...shadow }}>
        <LinearGradient colors={['#6a01a3', '#3f0263', '#4c1d95']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 16 }}>
          <PictureText style={{ color: '#ffffffcc', fontWeight: '800', letterSpacing: 1.5, fontSize: 10 }}>WAYFARE · 2026</PictureText>
          <PictureText style={{ color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 4, lineHeight: 25 }}>My year in travel</PictureText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, padding: 9, borderRadius: 14, backgroundColor: '#ffffff1f' }}>
            <Icon name="image-filter-hdr" size={24} color="#fff" />
            <View style={{ flex: 1 }}>
              <PictureText style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>The Summit Seeker</PictureText>
              <PictureText style={{ color: '#ffffffd0', fontSize: 11 }}>Thin air and big views.</PictureText>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
            {stat('6', 'journeys')}
            {stat('1,240 km', 'of routes')}
            {stat('182', 'moments')}
            {stat('4,551 m', 'highest point')}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}>
            <Image source={LOGO} style={{ width: 22, height: 12, tintColor: '#fff' }} resizeMode="contain" />
            <PictureText style={{ color: '#ffffffb3', fontSize: 9, fontWeight: '800', letterSpacing: 1 }}>JOURNALED ON WAYFARE</PictureText>
          </View>
        </LinearGradient>
      </View>
      <Note text="share it in one tap" font={hand} arrow="up-left" style={{ right: 6, top: 330 }} />
    </View>
  );
}

type Slide = { key: string; title: string; body: string; glow: string; art: (hand?: string) => ReactNode; label: string };

const SLIDES: Slide[] = [
  {
    key: 'journeys',
    title: 'Every trip, kept as it happened',
    body: 'Moments, photos, your route and what you spent, together in one journey. It all works with no signal.',
    glow: '#e9d5f7',
    art: hand => <JourneyArt hand={hand} />,
    label: 'A journey, Spiti with the gang, on day 3 of 6, with a moment saved offline: chai at the dhaba in Kaza, mood cold, 40 rupees.',
  },
  {
    key: 'diary',
    title: 'A page for every day',
    body: 'Not just trips. Write a little each day, add a photo right where it belongs, and how the day felt.',
    glow: '#ffe2c4',
    art: hand => <DiaryArt hand={hand} />,
    label: 'A diary page for Friday 14 November with a photo between the lines and a calm mood.',
  },
  {
    key: 'year',
    title: 'Your year, told back to you',
    body: 'Wayfare turns your journeys and pages into your year in travel. Peek at it any time, share it in December.',
    glow: '#ddd0fb',
    art: hand => <WrappedArt hand={hand} />,
    label: 'A year in travel card: The Summit Seeker, 6 journeys, 1,240 km, 182 moments, highest point 4,551 metres, with a mood calendar and places behind it.',
  },
];

export default function OnboardingScreen() {
  const { width } = usePageDimensions();
  const insets = useSafeAreaInsets();
  const [fontsLoaded] = useFonts({ Kalam_700Bold });
  const hand = fontsLoaded ? 'Kalam_700Bold' : undefined;
  const [index, setIndex] = useState(0);
  // Each page is as tall as the room between the logo and the dots (measured), so its picture fits there.
  const [pageHeight, setPageHeight] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);
  const last = index === SLIDES.length - 1;
  // The picture shrinks on small phones so the words under it always fit (they take about 190 px).
  const artScale = Math.max(0.62, Math.min(1.12, (width - 40) / 320, pageHeight ? (pageHeight - 200) / 370 : 1));
  // With large text they take far more: what each page's words leave for its picture (measured).
  const [rooms, setRooms] = useState<Record<string, number>>({});

  const finish = async () => {
    await completeOnboarding();
    router.replace('/');
  };
  const goTo = (i: number) => {
    // The page number moves with the tap itself: phones don't always report when a programmatic
    // scroll ends, which left "Next" stuck on the second page.
    setIndex(i);
    listRef.current?.scrollToOffset({ offset: i * width, animated: true });
  };
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width));

  return (
    <View style={{ flex: 1, backgroundColor: PAPER, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }}>
      <StatusBar style="dark" />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10 }}>
        <Image source={LOGO} style={{ width: 54, height: 30, tintColor: PURPLE }} resizeMode="contain" accessibilityLabel="Wayfare" />
        {last ? null : (
          <Pressable onPress={finish} accessibilityRole="button" hitSlop={12}>
            <Text style={{ color: '#9c8b79', fontWeight: '700', fontSize: 15 }}>Skip</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        ref={listRef}
        style={{ flex: 1 }}
        onLayout={e => setPageHeight(e.nativeEvent.layout.height)}
        data={SLIDES}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={s => s.key}
        onMomentumScrollEnd={onScrollEnd}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item }) => {
          const scale = Math.min(artScale, (rooms[item.key] ?? PICTURE) / PICTURE);
          return (
            // Still too many words for a small phone at its largest text: then the page scrolls.
            <ScrollView alwaysBounceVertical={false} style={{ width, height: pageHeight || undefined }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 28, paddingBottom: 8 }}>
              <View
                style={{ flex: 1 }}
                onLayout={e => {
                  const { height } = e.nativeEvent.layout;
                  setRooms(r => (r[item.key] === height ? r : { ...r, [item.key]: height }));
                }}
                accessible
                accessibilityRole="image"
                accessibilityLabel={item.label}
              >
                {scale < 0.35 ? null : ( // too small to make anything out
                  <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                    {/* A soft wash of colour behind the picture. */}
                    <View style={{ position: 'absolute', width: 300 * scale, height: 300 * scale, borderRadius: 150 * scale, backgroundColor: item.glow, opacity: 0.7 }} />
                    <View style={{ transform: [{ scale }] }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                      {item.art(hand)}
                    </View>
                  </View>
                )}
              </View>
              <Text accessibilityRole="header" style={{ fontFamily: serif, color: INK, fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.3 }}>
                {item.title}
              </Text>
              <Text style={{ color: BODY, fontSize: 16, lineHeight: 24, marginTop: 10, marginBottom: 8 }}>{item.body}</Text>
            </ScrollView>
          );
        }}
      />

      <View style={{ paddingHorizontal: 28, paddingTop: 14, gap: 18 }}>
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Page ${index + 1} of ${SLIDES.length}`}>
          {SLIDES.map((s, i) => (
            <View key={s.key} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? PURPLE : '#d9ccb8' }} />
          ))}
        </View>
        <Button
          mode="contained"
          buttonColor={PURPLE}
          textColor="#fff"
          onPress={() => (last ? finish() : goTo(index + 1))}
          contentStyle={{ minHeight: 52 }}
          labelStyle={{ fontSize: 16, fontWeight: '700' }}
          style={{ borderRadius: 26 }}
        >
          {last ? 'Get started' : 'Next'}
        </Button>
        <FromAriyoo ink={INK} muted={BODY} style={{ marginTop: -4 }} />
      </View>
    </View>
  );
}
