import { Image } from 'expo-image';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pictureSource } from '../lib/cloudPicture';
import { MAX_ZOOM, movedPoint, PHOTO_POINT, photoPlace, zoomedPoint, type CoverPoint } from '../lib/coverLayout';
import { ON_COMPUTER, ON_WEB } from '../lib/onTheWeb';
import { AppModal } from './AppModal';
import { Icon } from './Icon';

type Size = { width: number; height: number };
export type CropPicture = {
  uri: string;
  /** Where it sits now. */
  point: CoverPoint;
  /** The shape of the frame it shows in. */
  frame: Size;
};

type Props = {
  visible: boolean;
  pictures: CropPicture[];
  onDone: (points: CoverPoint[]) => void;
  onClose: () => void;
};

const INK = '#120b16';
const STEP = 0.25;
/** The browser must not scroll or zoom the page itself while fingers are on the photo. */
const OURS = ON_WEB ? ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object) : undefined;

/** Where the fingers are: their middle, and how far apart two of them are. */
function grip(e: GestureResponderEvent) {
  const all = e.nativeEvent.touches?.length ? e.nativeEvent.touches : [e.nativeEvent];
  const [a, b] = all;
  return b
    ? { fingers: 2, x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2, apart: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) }
    : { fingers: 1, x: a.pageX, y: a.pageY, apart: 0 };
}

/**
 * Crops a cover's photos: what lies in the bright frame is what the cover shows. One finger moves the photo, two (or the bar)
 * make it larger. The photo itself stays whole, so it can always be cropped another way. Of a collage, one after the other.
 */
export function PhotoCrop(props: Props) {
  // A window of its own for each opening: it starts from where the photos sit now.
  return props.visible ? <CropWindow {...props} /> : null;
}

function CropWindow({ pictures, onDone, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [points, setPoints] = useState(() => pictures.map(p => p.point));
  const [at, setAt] = useState(0);
  const [stage, setStage] = useState<Size>({ width: 0, height: 0 });
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const [failed, setFailed] = useState<string | null>(null);

  const picture = pictures[at];
  const point = points[at];
  const size = sizes[picture.uri];
  // As large as there is room for, with a little of the photo around it.
  const scale = Math.max(0, Math.min((stage.width - 40) / picture.frame.width, (stage.height - 48) / picture.frame.height));
  const frame = { width: picture.frame.width * scale, height: picture.frame.height * scale };
  const corner = { left: (stage.width - frame.width) / 2, top: (stage.height - frame.height) / 2 };
  const place = size && scale > 0 ? photoPlace(point, frame, size) : null;

  const put = (next: CoverPoint) => setPoints(all => all.map((p, i) => (i === at ? next : p)));
  const latest = useRef({ point, frame, size, put });
  latest.current = { point, frame, size, put };
  const held = useRef<ReturnType<typeof grip> | null>(null);
  const fingers = useMemo(() => {
    const follow = (e: GestureResponderEvent) => {
      const { frame: f, size: s, point: from, put: set } = latest.current;
      const now = grip(e);
      const before = held.current;
      held.current = now;
      if (!s || !before || before.fingers !== now.fingers) return;
      const larger = now.fingers === 2 && before.apart > 0 ? zoomedPoint(from, (from.zoom ?? 1) * (now.apart / before.apart), f, s) : from;
      const next = movedPoint(larger, { dx: now.x - before.x, dy: now.y - before.y }, f, s);
      latest.current.point = next;
      set(next);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      // Each finger that comes down or goes up: the photo goes on from where it is.
      onPanResponderStart: e => {
        held.current = grip(e);
      },
      onPanResponderEnd: e => {
        held.current = grip(e);
      },
      onPanResponderMove: follow,
      onPanResponderRelease: () => {
        held.current = null;
      },
    });
  }, []);

  const zoom = point.zoom ?? 1;
  const zoomTo = (to: number) => size && put(zoomedPoint(point, to, frame, size));
  const untouched = zoom === 1 && point.x === PHOTO_POINT.x && point.y === PHOTO_POINT.y;
  const shade = { position: 'absolute', backgroundColor: 'rgba(18,11,22,0.66)' } as const;

  return (
    <AppModal visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: INK, paddingTop: insets.top + 6, paddingBottom: Math.max(insets.bottom, 14) }}>
        <View style={styles.bar}>
          <Button textColor="#fff" onPress={onClose} contentStyle={{ minHeight: 44 }}>Cancel</Button>
          <Text style={{ flex: 1, textAlign: 'center', color: '#fff', fontSize: 17, fontWeight: '800' }} accessibilityRole="header">Crop</Text>
          <Button mode="contained" onPress={() => onDone(points)} contentStyle={{ minHeight: 44, paddingHorizontal: 6 }}>Done</Button>
        </View>

        <View
          {...fingers.panHandlers}
          onLayout={e => setStage({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
          style={[{ flex: 1, overflow: 'hidden', marginTop: 6 }, OURS]}
          accessible
          accessibilityRole="image"
          accessibilityLabel="The photo and its frame"
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {scale > 0 ? (
              <Image
                key={picture.uri}
                source={pictureSource(picture.uri)}
                style={{ position: 'absolute', left: corner.left + (place?.left ?? 0), top: corner.top + (place?.top ?? 0), width: place?.width ?? frame.width, height: place?.height ?? frame.height, opacity: place ? 1 : 0 }}
                contentFit="fill"
                onLoad={e => setSizes(all => ({ ...all, [picture.uri]: { width: e.source.width, height: e.source.height } }))}
                onError={() => setFailed(picture.uri)}
              />
            ) : null}
            {!size && scale > 0 ? (
              <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 40 }]}>
                {failed === picture.uri ? <Text style={{ color: '#fff', textAlign: 'center' }}>This photo could not be loaded. Check your connection.</Text> : <ActivityIndicator color="#fff" accessibilityLabel="Loading the photo" />}
              </View>
            ) : null}
            <View style={[shade, { left: 0, right: 0, top: 0, height: corner.top }]} />
            <View style={[shade, { left: 0, right: 0, bottom: 0, height: corner.top }]} />
            <View style={[shade, { left: 0, width: corner.left, top: corner.top, height: frame.height }]} />
            <View style={[shade, { right: 0, width: corner.left, top: corner.top, height: frame.height }]} />
            <View style={[styles.frame, corner, frame]}>
              {[1, 2].map(n => <View key={`v${n}`} style={[styles.line, { left: `${(n * 100) / 3}%`, top: 0, bottom: 0, width: StyleSheet.hairlineWidth }]} />)}
              {[1, 2].map(n => <View key={`h${n}`} style={[styles.line, { top: `${(n * 100) / 3}%`, left: 0, right: 0, height: StyleSheet.hairlineWidth }]} />)}
            </View>
          </View>
        </View>

        <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
          <Text style={{ color: '#ffffffcc', fontSize: 13, textAlign: 'center' }}>
            {ON_COMPUTER ? 'Drag to move it. Use the bar to make it larger.' : 'Drag to move it. Pinch or use the bar to make it larger.'}
          </Text>
          <ZoomBar value={zoom} onChange={zoomTo} />
          {pictures.length > 1 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityRole="tablist">
              {pictures.map((p, i) => (
                <Pressable
                  key={`${i}-${p.uri}`}
                  onPress={() => setAt(i)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: i === at }}
                  accessibilityLabel={`Photo ${i + 1} of the collage`}
                  style={{ width: 48, height: 48, borderRadius: 12, overflow: 'hidden', borderWidth: 2.5, borderColor: i === at ? '#fff' : 'transparent', opacity: i === at ? 1 : 0.6 }}
                >
                  <Image source={pictureSource(p.uri)} style={{ flex: 1 }} contentFit="cover" />
                </Pressable>
              ))}
            </View>
          ) : null}
          <Button textColor="#fff" icon="restore" disabled={untouched} onPress={() => put(PHOTO_POINT)} style={{ alignSelf: 'center', opacity: untouched ? 0.45 : 1 }} contentStyle={{ minHeight: 44 }}>
            Start over
          </Button>
        </View>
      </View>
    </AppModal>
  );
}

/** From the whole photo to MAX_ZOOM: drag along it, or tap − and +. */
function ZoomBar({ value, onChange }: { value: number; onChange: (zoom: number) => void }) {
  const width = useRef(1);
  const start = useRef(1);
  const latest = useRef(onChange);
  latest.current = onChange;
  const drag = useMemo(() => {
    const to = (x: number) => latest.current(1 + Math.max(0, Math.min(1, x / width.current)) * (MAX_ZOOM - 1));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        start.current = e.nativeEvent.locationX;
        to(start.current);
      },
      onPanResponderMove: (_e, g) => to(start.current + g.dx),
    });
  }, []);
  const share = (value - 1) / (MAX_ZOOM - 1);
  const button = (icon: string, label: string, by: number, off: boolean) => (
    <Pressable onPress={() => onChange(value + by)} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} style={[styles.round, { opacity: off ? 0.4 : 1 }]}>
      <Icon name={icon} size={22} color="#fff" />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {button('minus', 'Smaller', -STEP, value <= 1)}
      <View
        {...drag.panHandlers}
        onLayout={e => {
          width.current = Math.max(1, e.nativeEvent.layout.width);
        }}
        style={[{ flex: 1, height: 44, justifyContent: 'center' }, OURS]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Size of the photo"
        aria-valuemin={100}
        aria-valuemax={MAX_ZOOM * 100}
        aria-valuenow={Math.round(value * 100)}
        aria-valuetext={`${Math.round(value * 100)} per cent`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => onChange(value + (e.nativeEvent.actionName === 'increment' ? STEP : -STEP))}
      >
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: '#ffffff4d' }}>
          <View style={{ height: 4, borderRadius: 2, width: `${share * 100}%`, backgroundColor: '#fff' }} />
          <View style={{ position: 'absolute', left: `${share * 100}%`, top: -10, marginLeft: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' }} />
        </View>
      </View>
      {button('plus', 'Larger', STEP, value >= MAX_ZOOM)}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, width: '100%', maxWidth: 640, alignSelf: 'center' },
  frame: { position: 'absolute', borderWidth: 2, borderColor: '#fff', borderRadius: 3 },
  line: { position: 'absolute', backgroundColor: '#ffffff80' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
