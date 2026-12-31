import { Image, type ImageContentFit } from 'expo-image';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { pictureSource } from '../lib/cloudPicture';
import { isVideoUri, stillFor } from '../lib/media';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';
import { usePictureLoad } from './usePictureLoad';

/**
 * A photo, or a video clip's still frame with a play badge. Draws a dark tile with the badge when a
 * clip has no still frame. A photo that is on its way from the cloud (`uri` null: even its address is) says so with a small
 * wheel, and one that can't be loaded with a crossed-out picture: neither is just missing.
 */
export function MediaThumb({ uri, style, contentFit = 'cover', transition = 120, small = false }: { uri: string | null; style: StyleProp<ViewStyle>; contentFit?: ImageContentFit; transition?: number; small?: boolean }) {
  const { colors } = useAppTheme();
  const video = isVideoUri(uri);
  const load = usePictureLoad(uri);
  return (
    <View style={[{ backgroundColor: video ? '#1d1b22' : colors.surfaceVariant }, style, { overflow: 'hidden' }]}>
      {uri && !load.failed ? (
        <Image key={load.attempt} source={pictureSource(stillFor(uri))} style={StyleSheet.absoluteFill} contentFit={contentFit} transition={transition} onLoad={load.onLoad} onError={load.onError} />
      ) : null}
      {!video && (load.waiting || load.failed) ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
          {load.failed ? <Icon name="image-off-outline" size={small ? 20 : 28} color={colors.onSurfaceVariant} /> : <ActivityIndicator size="small" color={colors.primary} accessibilityLabel="Loading the photo" />}
        </View>
      ) : null}
      {video ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
          <View style={{ width: small ? 30 : 46, height: small ? 30 : 46, borderRadius: 23, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="play" size={small ? 18 : 28} color="#fff" />
          </View>
        </View>
      ) : null}
    </View>
  );
}
