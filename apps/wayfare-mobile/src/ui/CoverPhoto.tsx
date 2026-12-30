import { Image } from 'expo-image';
import { useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { cloudKey, pictureSource } from '../lib/cloudPicture';
import { canMovePhoto, movedPoint, PHOTO_POINT, type CoverPoint } from '../lib/coverLayout';

type Props = {
  uri: string;
  /** Which part of the photo shows when it doesn't fit its frame (see CoverPoint). */
  point?: CoverPoint;
  /** Given: a finger moves the photo inside its frame. */
  onMove?: (point: CoverPoint) => void;
  imageKey?: string | number;
  transition?: number;
  /** Called when the photo has loaded or failed. */
  onSettled?: () => void;
  onFailed?: (uri: string) => void;
};

/** How far one step moves it, for somebody who uses the screen reader instead of dragging. */
const STEP = 10;

/** A cover's photo, filling its parent. It keeps the part you chose in sight, whatever the shape of the frame. */
export function CoverPhoto({ uri, point = PHOTO_POINT, onMove, imageKey, transition = 150, onSettled, onFailed }: Props) {
  const frame = useRef({ width: 0, height: 0 });
  const picture = useRef({ width: 0, height: 0 });
  const from = useRef(point);
  const latest = useRef({ point, onMove });
  latest.current = { point, onMove };
  const drag = useMemo(
    () =>
      PanResponder.create({
        // Taken at the first touch, or the page would scroll along with the photo.
        onStartShouldSetPanResponder: () => canMovePhoto(frame.current, picture.current, latest.current.point.zoom),
        onMoveShouldSetPanResponder: () => canMovePhoto(frame.current, picture.current, latest.current.point.zoom),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          from.current = latest.current.point;
        },
        onPanResponderMove: (_e, g) => latest.current.onMove?.(movedPoint(from.current, g, frame.current, picture.current)),
      }),
    []
  );
  const step = (by: number) => onMove?.({ ...point, y: Math.max(0, Math.min(100, point.y + by)) });
  // Cropped: a larger box, moved so that the same part stays in sight; what hangs over the frame is cut off.
  const over = (point.zoom ?? 1) - 1;
  const box = over > 0 ? ({ position: 'absolute', width: `${(1 + over) * 100}%`, height: `${(1 + over) * 100}%`, left: `${-over * point.x}%`, top: `${-over * point.y}%` } as const) : StyleSheet.absoluteFill;
  const image = (
    <Image
      key={imageKey}
      source={pictureSource(uri)}
      recyclingKey={cloudKey(uri) ?? uri}
      style={box}
      contentFit="cover"
      contentPosition={{ left: `${point.x}%`, top: `${point.y}%` }}
      transition={transition}
      onLoad={e => {
        picture.current = { width: e.source.width, height: e.source.height };
        onSettled?.();
      }}
      onError={() => {
        onFailed?.(uri);
        onSettled?.();
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
  const photo = over > 0 ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>{image}</View> : image;
  if (!onMove) return photo;
  return (
    <View
      {...drag.panHandlers}
      style={StyleSheet.absoluteFill}
      onLayout={e => {
        frame.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height };
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Position of the photo"
      accessibilityHint="Drag the photo to choose what shows"
      accessibilityValue={{ text: `${point.y} per cent down` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => step(e.nativeEvent.actionName === 'increment' ? STEP : -STEP)}
    >
      {photo}
    </View>
  );
}
