import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { IconButton, Text } from 'react-native-paper';
import { isVideoUri } from '../lib/media';
import { ON_COMPUTER, ON_WEB } from '../lib/onTheWeb';
import { usePageDimensions } from '../lib/pageWidth';
import { AppModal } from './AppModal';
import { MediaThumb } from './MediaThumb';
import { VideoClip } from './VideoClip';
import { ZoomableImage } from './ZoomableImage';

type Props = { uris: string[]; height?: number; radius?: number };

/** 1–4 tile layout (with "+N"), tap to open a swipeable full-screen viewer. */
export function PhotoGrid({ uris, height = 220, radius = 14 }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  if (!uris.length) return null;
  const shown = uris.slice(0, 4);
  const extra = uris.length - shown.length;
  const tile = (uri: string, i: number, style: object) => (
    <Pressable key={uri + i} style={[{ overflow: 'hidden' }, style]} onPress={() => setOpen(i)} accessibilityLabel={`Photo ${i + 1} of ${uris.length}`}>
      <MediaThumb uri={uri} style={{ width: '100%', height: '100%' }} />
      {i === 3 && extra > 0 ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>+{extra}</Text>
        </View>
      ) : null}
    </Pressable>
  );
  let body;
  if (shown.length === 1) body = tile(shown[0], 0, { flex: 1 });
  else if (shown.length === 2) body = <View style={{ flex: 1, flexDirection: 'row', gap: 3 }}>{shown.map((u, i) => tile(u, i, { flex: 1 }))}</View>;
  else
    body = (
      <View style={{ flex: 1, flexDirection: 'row', gap: 3 }}>
        {tile(shown[0], 0, { flex: 2 })}
        <View style={{ flex: 1, gap: 3 }}>{shown.slice(1).map((u, i) => tile(u, i + 1, { flex: 1 }))}</View>
      </View>
    );
  return (
    <>
      <View style={{ height, borderRadius: radius, overflow: 'hidden' }}>{body}</View>
      <PhotoViewer uris={uris} index={open} onClose={() => setOpen(null)} />
    </>
  );
}

/**
 * Full-screen photos: swipe sideways between them, double-tap or pinch to zoom (paging pauses while
 * a photo is zoomed), tap once to hide or show the buttons. A mouse can't swipe: on a computer there are arrows, on the
 * page and on the keyboard.
 */
export function PhotoViewer({ uris, index, onClose }: { /** null: its address is still on its way. */ uris: (string | null)[]; index: number | null; onClose: () => void }) {
  const { width, height } = usePageDimensions();
  const [zoomed, setZoomed] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [at, setAt] = useState(index ?? 0);
  const onZoomChange = useCallback((z: boolean) => setZoomed(z), []);
  const toggleChrome = useCallback(() => setChrome(c => !c), []);
  const list = useRef<FlatList<string | null>>(null);
  const turnTo = (i: number) => {
    if (i < 0 || i >= uris.length) return;
    setZoomed(false);
    list.current?.scrollToOffset({ offset: width * i, animated: true });
  };
  const turn = useRef(turnTo);
  const now = useRef(at);
  useEffect(() => {
    turn.current = turnTo;
    now.current = at;
  });
  useEffect(() => {
    if (!ON_COMPUTER || index == null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') turn.current(now.current - 1);
      if (e.key === 'ArrowRight') turn.current(now.current + 1);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [index]);
  return (
    <AppModal visible={index != null} transparent animationType="fade" onRequestClose={onClose} onShow={() => { setAt(index ?? 0); setZoomed(false); setChrome(true); }}>
      {/* Gestures inside a window of its own need their own root on Android. */}
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
        {/* First, though it lies on top: a browser gives the focus to the first thing that takes it. That was the clip, wherever
            it stood in the row, and Safari went there instead of to the photo that was tapped. */}
        {chrome ? (
          <View style={{ position: 'absolute', zIndex: 1, top: 40, left: 8, right: 8, flexDirection: 'row', alignItems: 'center' }} pointerEvents="box-none">
            {uris.length > 1 ? <Text style={{ color: '#fff', marginLeft: 12, fontWeight: '600' }}>{`${Math.min(at, uris.length - 1) + 1} / ${uris.length}`}</Text> : null}
            <View style={{ flex: 1 }} />
            <IconButton icon="close" iconColor="#fff" size={28} onPress={onClose} accessibilityLabel="Close photo" />
          </View>
        ) : null}
        <FlatList
          ref={list}
          data={uris}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          initialScrollIndex={index ?? 0}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={e => setAt(Math.round(e.nativeEvent.contentOffset.x / width))}
          // A browser never says that a swipe has come to rest, only where the page is.
          onScroll={ON_WEB ? e => setAt(Math.round(e.nativeEvent.contentOffset.x / width)) : undefined}
          scrollEventThrottle={32}
          keyExtractor={(_, i) => String(i)}
          extraData={`${zoomed}-${at}`}
          renderItem={({ item, index: i }) =>
            item && isVideoUri(item) ? (
              <VideoClip uri={item} width={width} height={height} active={i === at} />
            ) : (
              <ZoomableImage uri={item} width={width} height={height} zoomed={zoomed} onZoomChange={onZoomChange} onTap={toggleChrome} />
            )
          }
        />
        {ON_COMPUTER && chrome && uris.length > 1 ? (
          <View style={{ position: 'absolute', top: '50%', marginTop: -28, left: 4, right: 4, flexDirection: 'row', justifyContent: 'space-between' }} pointerEvents="box-none">
            {at > 0 ? <IconButton icon="chevron-left" iconColor="#fff" containerColor="rgba(0,0,0,0.45)" size={32} onPress={() => turnTo(at - 1)} accessibilityLabel="Previous photo" /> : <View />}
            {at < uris.length - 1 ? <IconButton icon="chevron-right" iconColor="#fff" containerColor="rgba(0,0,0,0.45)" size={32} onPress={() => turnTo(at + 1)} accessibilityLabel="Next photo" /> : null}
          </View>
        ) : null}
      </GestureHandlerRootView>
    </AppModal>
  );
}
