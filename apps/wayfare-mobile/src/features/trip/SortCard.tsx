import { Image } from 'expo-image';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Button, Text } from 'react-native-paper';
import { useStills } from '../../lib/clipStill';
import type { SortMoment, SortPhoto } from '../../lib/momentSort';
import { ON_COMPUTER } from '../../lib/onTheWeb';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';
import { TextInput } from '../../ui/TextInput';
import { MAX_MOMENT_TEXT } from './MomentComposer';

/** A finger holds a photo this long before it comes along; moved at once, it scrolls the page. */
const HOLD_MS = 220;

export const shortTime = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export type DragHandlers = {
  lift: (photo: SortPhoto, x: number, y: number) => void;
  move: (x: number, y: number) => void;
  end: (drop: boolean) => void;
};

/**
 * The small picture of a photo or clip. It asks for its picture itself: when thirty of them come in one by one, the page
 * around them isn't drawn again each time.
 */
export function PhotoStill({ photo }: { photo: SortPhoto }) {
  const { colors } = useAppTheme();
  const [broken, setBroken] = useState(false);
  const still = useStills([photo])(photo);
  return (
    <>
      {still ? (
        <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} onLoad={() => setBroken(false)} onError={() => setBroken(true)} />
      ) : (
        <View style={styles.middle}><ActivityIndicator color={colors.primary} /></View>
      )}
      {broken && !photo.video ? <View style={styles.middle}><Icon name="image-broken-variant" size={24} color={colors.muted} /></View> : null}
    </>
  );
}

type ThumbProps = {
  photo: SortPhoto;
  /** Its place in the moment, said to people who can't see it. */
  index: number;
  gone: boolean;
  open: boolean;
  canDrag: boolean;
  onTap: (photo: SortPhoto) => void;
  drag: DragHandlers;
};

function Thumb({ photo, index, gone, open, canDrag, onTap, drag }: ThumbProps) {
  const { colors } = useAppTheme();
  // The gesture is made once: a new one in the middle of a drag would let the photo go.
  const now = useRef({ photo, drag });
  now.current = { photo, drag };
  const pan = useMemo(() => {
    const g = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .enabled(canDrag)
      .onStart(e => now.current.drag.lift(now.current.photo, e.absoluteX, e.absoluteY))
      .onUpdate(e => now.current.drag.move(e.absoluteX, e.absoluteY))
      .onEnd((_e, whole) => now.current.drag.end(whole))
      .onFinalize(() => now.current.drag.end(false));
    return ON_COMPUTER ? g.minDistance(8) : g.activateAfterLongPress(HOLD_MS);
  }, [canDrag]);
  const what = photo.video ? 'Video clip' : 'Photo';
  const name = `${what} ${index + 1}${photo.takenAt ? `, ${shortTime(photo.takenAt)}` : ''}`;
  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View collapsable={false} style={{ opacity: gone ? 0.25 : 1 }}>
        <Pressable
          onPress={() => onTap(photo)}
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityHint={canDrag ? 'Shows where it can go. Hold it to drag it to another moment.' : 'Shows what you can do with it.'}
          accessibilityState={{ expanded: open }}
          style={[styles.thumb, { backgroundColor: colors.surface, borderColor: open ? colors.primary : 'transparent' }]}
        >
          {/* The picture itself takes no touch: a browser would drag it away or offer to save it. */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <PhotoStill photo={photo} />
            {photo.video ? <View style={[styles.middle, styles.play]}><Icon name="play-circle" size={24} color="#fff" /></View> : null}
            {photo.takenAt ? (
              <View style={styles.time}>
                <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '700' }} maxFontSizeMultiplier={1.1} numberOfLines={1}>
                  {shortTime(photo.takenAt).replace(/\s?[ap]m$/i, '')}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
    </GestureDetector>
  );
}

type Props = {
  moment: SortMoment;
  title: string;
  subtitle: string;
  liftedId: string | null;
  /** The photo let go now lands here. */
  over: boolean;
  /** Its menu is open. */
  selected: boolean;
  openPhotoId: string | null;
  canDrag: boolean;
  /** Where the photo that was tapped can go. */
  actions: { label: string; onPress: () => void }[];
  /** What was added: mood, place, money… */
  pills: ReactNode;
  drag: DragHandlers;
  onTapPhoto: (photo: SortPhoto) => void;
  onText: (text: string) => void;
  onMenu: () => void;
  menuDisabled: boolean;
};

/** One of several moments while photos are being sorted: its time, its photos, its words, and + for everything else. */
export function SortCard({ moment, title, subtitle, liftedId, over, selected, openPhotoId, canDrag, actions, pills, drag, onTapPhoto, onText, onMenu, menuDisabled }: Props) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const rim = over ? colors.secondary : selected ? colors.primary : 'transparent';
  return (
    <View style={[styles.card, { backgroundColor: colors.primaryContainer, borderColor: rim }]}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.onPrimaryContainer }} accessibilityRole="header">{title}</Text>
        <Text style={{ fontSize: 13, color: colors.onSurfaceVariant }}>{subtitle}</Text>
      </View>
      {moment.photos.length ? (
        <View style={styles.strip}>
          {moment.photos.map((p, i) => (
            <Thumb key={p.id} photo={p} index={i} gone={liftedId === p.id} open={openPhotoId === p.id} canDrag={canDrag} onTap={onTapPhoto} drag={drag} />
          ))}
        </View>
      ) : (
        <Text style={{ fontSize: 13, color: colors.onSurfaceVariant }}>No photos in this one any more.</Text>
      )}
      {actions.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {actions.map(a => (
            <Button key={a.label} compact mode="contained" buttonColor={colors.surface} textColor={colors.primary} onPress={a.onPress} contentStyle={{ minHeight: 40, paddingHorizontal: 6 }}>
              {a.label}
            </Button>
          ))}
        </View>
      ) : null}
      {pills}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={[styles.words, { backgroundColor: colors.surface, borderColor: focused ? colors.primary : colors.surface }]}>
          <TextInput
            mode="flat"
            dense
            multiline
            value={moment.text}
            onChangeText={onText}
            placeholder="What happened?"
            accessibilityLabel={`What happened, ${title}`}
            maxLength={MAX_MOMENT_TEXT}
            style={{ backgroundColor: 'transparent', minHeight: 44, maxHeight: 140, fontSize: 16 }}
            underlineColor="transparent"
            activeUnderlineColor="transparent"
            cursorColor={colors.primary}
            selectionColor={`${colors.primary}55`}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
        </View>
        <Pressable
          onPress={onMenu}
          disabled={menuDisabled}
          accessibilityRole="button"
          accessibilityLabel={selected ? `Close the menu, ${title}` : `Add mood, photo, voice, place, money or time, ${title}`}
          accessibilityState={{ expanded: selected, disabled: menuDisabled }}
          style={({ pressed }) => [styles.plus, { backgroundColor: selected ? colors.onPrimaryContainer : colors.primary, opacity: menuDisabled ? 0.45 : pressed ? 0.8 : 1 }]}
        >
          <Icon name={selected ? 'close' : 'plus'} size={24} color={selected ? colors.primaryContainer : colors.onPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 2.5, padding: 12, gap: 10 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  thumb: { width: 64, height: 64, borderRadius: 14, borderWidth: 2, overflow: 'hidden' },
  middle: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  play: { backgroundColor: 'rgba(0,0,0,0.18)' },
  time: { position: 'absolute', left: 3, bottom: 3, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8, backgroundColor: 'rgba(20,10,28,0.72)' },
  words: { flex: 1, borderRadius: 16, borderWidth: 1.5, overflow: 'hidden' },
  plus: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
