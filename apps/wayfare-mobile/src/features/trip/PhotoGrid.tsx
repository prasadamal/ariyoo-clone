import { MediaThumb } from '../../ui/MediaThumb';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { listTripMedia } from '../../lib/localDb';
import { pictureUri } from '../../lib/media';
import { picturesOf } from '../../lib/useEntryPictures';
import { usePageDimensions } from '../../lib/pageWidth';
import { useAppTheme } from '../../theme';
import { PhotoViewer } from '../../ui/PhotoGrid';

/** Every photo of a journey in a three-column grid; tap one to see it large (swipe, double-tap to zoom). */
export function PhotoGrid({ tripId, refreshKey }: { tripId: string; refreshKey?: number }) {
  const { colors } = useAppTheme();
  const { width } = usePageDimensions();
  const [uris, setUris] = useState<(string | null)[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const size = Math.floor((Math.min(width, 520) - 32 - 8) / 3);

  useEffect(() => {
    let active = true;
    (async () => {
      const media = picturesOf(await listTripMedia(tripId)).reverse();
      if (!active) return;
      // The grid stands at once; what is in the cloud fills its places.
      setUris(media.map(m => m.local_uri || null));
      if (media.every(m => m.local_uri)) return;
      const resolved = await Promise.all(media.map(m => pictureUri(m)));
      if (active) setUris(resolved);
    })().catch(() => active && setUris([]));
    return () => {
      active = false;
    };
  }, [tripId, refreshKey]);

  if (uris == null) return <ActivityIndicator style={{ marginVertical: 24 }} color={colors.primary} />;
  if (!uris.length) return <Text style={{ color: colors.muted, textAlign: 'center', marginVertical: 24 }}>No photos in this journey yet.</Text>;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {uris.map((uri, i) => (
        <Pressable key={i} onPress={() => setOpen(i)} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} of ${uris.length}`}>
          <MediaThumb uri={uri} style={{ width: size, height: size, borderRadius: 10, backgroundColor: colors.surfaceVariant }} small />
        </Pressable>
      ))}
      <PhotoViewer uris={uris} index={open} onClose={() => setOpen(null)} />
    </View>
  );
}
