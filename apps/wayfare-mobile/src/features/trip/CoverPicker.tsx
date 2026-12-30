import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useToast } from '../../context/ToastContext';
import { coverFrames, PHOTO_POINT, type CoverPoint } from '../../lib/coverLayout';
import { DEVICE } from '../../lib/device';
import { persistCoverPhoto } from '../../lib/media';
import { usePageDimensions } from '../../lib/pageWidth';
import { userMessage } from '../../lib/userMessage';
import { useAppTheme } from '../../theme';
import { CoverCollage } from '../../ui/CoverCollage';
import { CoverPhoto } from '../../ui/CoverPhoto';
import { Icon } from '../../ui/Icon';
import { PhotoCrop } from '../../ui/PhotoCrop';
import { Sheet, SheetActions } from '../../ui/Sheet';
import { pickPhotos } from './photoPicker';

/** The cover on the journey's page: 210 high. */
export const COVER_HEIGHT = 210;

type Props = {
  value: string | null;
  onChange: (uri: string | null) => void;
  /** Where the photo sits in its frame; null: it was never moved. */
  point: CoverPoint | null;
  onMove: (point: CoverPoint) => void;
  /** What the cover shows without a photo from the gallery: one or more of the journey's own photos. */
  own?: { uris: string[]; points: CoverPoint[] } | null;
  onMoveOwn?: (points: CoverPoint[]) => void;
  /** Opens the page where one of the journey's photos, or a collage of them, is chosen. */
  onChooseOwn?: () => void;
  fallback?: number;
};

/** The journey's cover as it is now: move it, crop it, change it, remove it. A photo from the gallery stays on this phone. */
export function CoverPicker({ value, onChange, point, onMove, own, onMoveOwn, onChooseOwn, fallback }: Props) {
  const { colors } = useAppTheme();
  const { width } = usePageDimensions();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [choosing, setChoosing] = useState(false);

  const uris = value ? [value] : own?.uris ?? [];
  const points = value ? [point ?? PHOTO_POINT] : own?.points ?? [];
  const put = (next: CoverPoint[]) => (value ? onMove(next[0]) : onMoveOwn?.(next));
  const moveOne = (i: number, to: CoverPoint) => put(points.map((p, n) => (n === i ? to : p)));

  const choose = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const [photo] = await pickPhotos(false);
      if (photo) onChange(await persistCoverPhoto(photo.uri, photo));
    } catch (e) {
      toast(userMessage(e, 'Could not add the cover photo'));
    } finally {
      setBusy(false);
    }
  };
  const change = () => (own?.uris.length && onChooseOwn ? setChoosing(true) : void choose());

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '600' }}>Cover photo</Text>
      {uris.length ? (
        // As wide and high as on the journey's page, so what you see here is what shows there.
        <View style={{ height: COVER_HEIGHT, borderRadius: 22, overflow: 'hidden', backgroundColor: colors.surfaceVariant }}>
          {uris.length > 1 ? <CoverCollage uris={uris} points={points} onMove={moveOne} /> : <CoverPhoto uri={uris[0]} point={points[0]} onMove={p => moveOne(0, p)} />}
          <View pointerEvents="none" style={{ position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}>
            <Icon name="cursor-move" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>{uris.length > 1 ? 'Drag a photo to move it' : 'Drag the photo to move it'}</Text>
          </View>
        </View>
      ) : (
      <Pressable
        onPress={choose}
        accessibilityRole="button"
        accessibilityLabel="Add a cover photo"
        style={{ height: 130, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}
      >
        {fallback ? (
          // No photo of its own: the journey shows its default photo, so show that here too.
          <>
            <Image source={fallback} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
            <View style={{ position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Icon name="image-plus" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>Default photo · tap to use your own</Text>
            </View>
          </>
        ) : (
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Icon name="image-plus" size={30} color={colors.muted} />
            <Text style={{ color: colors.muted }}>Add a cover photo</Text>
          </View>
        )}
      </Pressable>
      )}
      {uris.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Button compact icon="crop" onPress={() => setCropping(true)} contentStyle={{ minHeight: 44 }} accessibilityLabel="Crop the cover photo">
            Crop
          </Button>
          <Button compact icon="image-edit-outline" onPress={change} loading={busy} contentStyle={{ minHeight: 44 }} accessibilityLabel="Change the cover photo">
            Change
          </Button>
          {value ? (
            <Button compact icon="delete-outline" textColor={colors.danger} onPress={() => onChange(null)} contentStyle={{ minHeight: 44 }} accessibilityLabel="Remove the cover photo">
              Remove
            </Button>
          ) : null}
        </View>
      ) : null}
      <PhotoCrop
        visible={cropping}
        pictures={coverFrames(uris.length, { width: width - 32, height: COVER_HEIGHT }).map((frame, i) => ({ uri: uris[i], point: points[i] ?? PHOTO_POINT, frame }))}
        onClose={() => setCropping(false)}
        onDone={next => {
          setCropping(false);
          put(next);
        }}
      />
      <Sheet visible={choosing} onDismiss={() => setChoosing(false)} title="Change the cover">
        <SheetActions
          actions={[
            {
              icon: 'view-grid-outline',
              label: 'From this journey’s photos',
              hint: 'One of them, or a collage',
              onPress: () => {
                setChoosing(false);
                onChooseOwn?.();
              },
            },
            {
              icon: 'image-plus',
              label: DEVICE === 'computer' ? 'From this computer' : 'From your gallery',
              hint: `Stays on this ${DEVICE}`,
              onPress: () => {
                setChoosing(false);
                void choose();
              },
            },
          ]}
        />
      </Sheet>
    </View>
  );
}
