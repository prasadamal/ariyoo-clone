import { Image, type ImageContentFit } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { isVideoUri, stillFor } from '../lib/media';
import { Icon } from './Icon';

/**
 * A photo, or a video clip's still frame with a play badge. Draws a dark tile with the badge when a
 * clip has no still frame.
 */
export function MediaThumb({ uri, style, contentFit = 'cover', transition = 120, small = false }: { uri: string; style: StyleProp<ViewStyle>; contentFit?: ImageContentFit; transition?: number; small?: boolean }) {
  const video = isVideoUri(uri);
  const [failed, setFailed] = useState(false);
  return (
    <View style={[style, { overflow: 'hidden', backgroundColor: video ? '#1d1b22' : undefined }]}>
      {!failed ? <Image source={{ uri: stillFor(uri) }} style={StyleSheet.absoluteFill} contentFit={contentFit} transition={transition} onError={() => video && setFailed(true)} /> : null}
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
