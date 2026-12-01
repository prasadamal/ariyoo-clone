import { Kalam_400Regular, Kalam_700Bold, useFonts } from '@expo-google-fonts/kalam';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ReactNode } from 'react';
import { FlatList, Image, Platform, Pressable, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { completeOnboarding } from '../src/lib/onboarding';

/**
 * The first screens: three pages of a paper diary, in Wayfare's own words. Handwriting (Kalam, made
 * in India), tape and small real details from Indian trips, so it reads like a notebook someone
 * kept, not a template. Only what this version does: the journal, the daily page, and safety.
 */
const PAPER = '#fbf6ea';
const INK = '#3b2f2a';
const FAINT = '#9c8b79';
const RULE = '#eadfca';
const MARGIN = '#f2b8b0';
const PURPLE = '#6a01a3';
const TAPE = '#f5d9a8cc';
const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' });

const LOGO = require('../assets/logo-mark.png');

type Slide = { title: string; body: string; art: (hand: Hand) => ReactNode; label: string };
type Hand = { regular?: string; bold?: string };

/** A strip of tape holding a card down. */
function Tape({ left, rotate = -4 }: { left: number | `${number}%`; rotate?: number }) {
  return <View style={{ position: 'absolute', top: -12, left, width: 74, height: 24, backgroundColor: TAPE, transform: [{ rotate: `${rotate}deg` }] }} />;
}

/** A diary page torn out and taped down: one real entry from a cold morning on a trek. */
function EntryArt({ regular, bold }: Hand) {
  const lines = ['Up at 5. Chai at the dhaba,', 'fingers frozen. No network', 'since yesterday. Writing', 'it anyway.'];
  return (
    <View style={{ width: 300, transform: [{ rotate: '-2deg' }] }}>
      <View style={{ backgroundColor: '#fffdf7', borderRadius: 6, paddingTop: 20, paddingBottom: 18, paddingLeft: 30, paddingRight: 16, shadowColor: '#5b4325', shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 4 }}>
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: 20, width: 1.5, backgroundColor: MARGIN }} />
        <Text style={{ fontFamily: regular, color: FAINT, fontSize: 15 }}>Tue, 14 Oct · Sankri</Text>
        {lines.map(l => (
          <View key={l} style={{ borderBottomWidth: 1, borderBottomColor: RULE }}>
            <Text style={{ fontFamily: regular, color: INK, fontSize: 18, lineHeight: 31 }} numberOfLines={1}>{l}</Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 }}>
          <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, backgroundColor: '#e7f0ff', transform: [{ rotate: '-3deg' }] }}>
            <Text style={{ fontFamily: bold, color: '#1d4ed8', fontSize: 15 }}>🥶 Cold</Text>
          </View>
          <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 4, borderWidth: 1.5, borderColor: '#e0a35c', borderStyle: 'dashed', transform: [{ rotate: '2deg' }] }}>
            <Text style={{ fontFamily: bold, color: '#a2560c', fontSize: 15 }}>₹40 chai</Text>
          </View>
        </View>
      </View>
      <Tape left={110} rotate={-3} />
    </View>
  );
}

/** A month of pages: a mood on most days, a few blank ones, and a note about the streak. */
function MonthArt({ regular, bold }: Hand) {
  const moods = ['😊', '', '😌', '😴', '', '😊', '🥹', '😅', '😌', '', '😊', '🔥', '😌', '😴', '😊', '', '😮', '😌', '😊', '😊', '😌'];
  return (
    <View style={{ width: 300, alignItems: 'center' }}>
      <View style={{ width: 280, backgroundColor: '#fffdf7', borderRadius: 8, padding: 14, transform: [{ rotate: '1.5deg' }], shadowColor: '#5b4325', shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 4 }}>
        <Text style={{ fontFamily: bold, color: INK, fontSize: 18, marginBottom: 6 }}>November</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {moods.map((m, i) => (
            <View key={i} style={{ width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: m ? '#f3e8fb' : 'transparent', borderWidth: m ? 0 : 1, borderColor: RULE }}>
                {m ? <Text style={{ fontSize: 16 }}>{m}</Text> : <Text style={{ fontFamily: regular, color: FAINT, fontSize: 12 }}>{i + 1}</Text>}
              </View>
            </View>
          ))}
        </View>
        <Tape left={100} rotate={2} />
      </View>
      {/* A note in the margin, with an arrow drawn by hand. */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', alignSelf: 'flex-end', marginTop: 4, marginRight: 4 }}>
        <Svg width={46} height={36} viewBox="0 0 46 36" style={{ marginBottom: 14 }}>
          <Path d="M42 30 C 30 32, 14 26, 8 8" stroke={PURPLE} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M3 14 L8 6 L14 12" stroke={PURPLE} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        <Text style={{ fontFamily: bold, color: PURPLE, fontSize: 18, transform: [{ rotate: '-3deg' }] }}>6 days in a row!</Text>
      </View>
    </View>
  );
}

/** A message home with the live link, and the SOS button as a stamp. */
function SafetyArt({ regular, bold }: Hand) {
  return (
    <View style={{ width: 300, alignItems: 'center' }}>
      <View style={{ alignSelf: 'flex-start', marginLeft: 6, marginBottom: 6 }}>
        <Text style={{ fontFamily: regular, color: FAINT, fontSize: 15 }}>to Amma</Text>
      </View>
      <View style={{ alignSelf: 'stretch', marginLeft: 24, backgroundColor: '#fffdf7', borderRadius: 18, borderTopRightRadius: 4, padding: 14, gap: 10, shadowColor: '#5b4325', shadowOpacity: 0.14, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 3 }}>
        <Text style={{ color: INK, fontSize: 16, lineHeight: 22 }}>Reached base camp. No signal after this, you can see where I am here 👇</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#f3e8fb', borderRadius: 12, padding: 10 }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#22a35a', borderWidth: 3, borderColor: '#c9f0d8' }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: INK, fontWeight: '700', fontSize: 14 }}>Live location</Text>
            <Text style={{ color: FAINT, fontSize: 12 }}>Opens in any browser, no app needed</Text>
          </View>
        </View>
      </View>
      <View style={{ alignSelf: 'flex-start', marginTop: 18, marginLeft: 10, width: 86, height: 86, borderRadius: 43, borderWidth: 3, borderColor: '#d93025', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-12deg' }] }}>
        <Text style={{ fontFamily: bold, color: '#d93025', fontSize: 26, lineHeight: 30 }}>SOS</Text>
        <Text style={{ fontFamily: regular, color: '#d93025', fontSize: 11, lineHeight: 13 }}>one tap</Text>
      </View>
    </View>
  );
}

const SLIDES: Slide[] = [
  {
    title: 'Write it down before you forget',
    body: 'A diary for your trips and your ordinary days. It works with no signal, and only you can read it.',
    art: h => <EntryArt {...h} />,
    label: 'A diary page from a trek: up at 5, chai at the dhaba, no network, writing anyway. Mood cold, 40 rupees on chai.',
  },
  {
    title: 'One page a day is enough',
    body: 'Add a photo where it belongs and how the day felt. Come December, flip back through your whole year.',
    art: h => <MonthArt {...h} />,
    label: 'A month of diary pages with a mood on most days, and a note: 6 days in a row.',
  },
  {
    title: 'Let home know you’re okay',
    body: 'Send family a live location link. If something goes wrong, SOS texts your contacts where you are, on mobile signal alone.',
    art: h => <SafetyArt {...h} />,
    label: 'A message home with a live location link, and a one-tap SOS stamp.',
  },
];

export default function OnboardingScreen() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [fontsLoaded] = useFonts({ Kalam_400Regular, Kalam_700Bold });
  const hand: Hand = fontsLoaded ? { regular: 'Kalam_400Regular', bold: 'Kalam_700Bold' } : {};
  const [index, setIndex] = useState(0);
  // Each page is as tall as the space between the logo and the dots (measured), so its drawing centres there.
  const [pageHeight, setPageHeight] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);
  const last = index === SLIDES.length - 1;
  // Small phones get a slightly smaller drawing, so the words always fit under it.
  const artScale = Math.max(0.7, Math.min(1, width / 370, (height - 380) / 330));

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
            <Text style={{ color: FAINT, fontWeight: '700', fontSize: 15 }}>Skip</Text>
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
        keyExtractor={s => s.title}
        onMomentumScrollEnd={onScrollEnd}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item }) => (
          <View style={{ width, height: pageHeight || undefined, paddingHorizontal: 28, paddingBottom: 8 }}>
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityRole="image" accessibilityLabel={item.label}>
              <View style={{ transform: [{ scale: artScale }] }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                {item.art(hand)}
              </View>
            </View>
            <Text accessibilityRole="header" style={{ fontFamily: serif, color: INK, fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.3 }}>
              {item.title}
            </Text>
            <Text style={{ color: '#5f5246', fontSize: 16, lineHeight: 24, marginTop: 10, marginBottom: 8 }}>{item.body}</Text>
          </View>
        )}
      />

      <View style={{ paddingHorizontal: 28, paddingTop: 14, gap: 18 }}>
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Page ${index + 1} of ${SLIDES.length}`}>
          {SLIDES.map((_, i) => (
            <View key={i} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? PURPLE : '#d9ccb8' }} />
          ))}
        </View>
        <Button
          mode="contained"
          buttonColor={PURPLE}
          textColor="#fff"
          onPress={() => (last ? finish() : goTo(index + 1))}
          contentStyle={{ height: 52 }}
          labelStyle={{ fontSize: 16, fontWeight: '700' }}
          style={{ borderRadius: 26 }}
        >
          {last ? 'Get started' : 'Next'}
        </Button>
      </View>
    </View>
  );
}
