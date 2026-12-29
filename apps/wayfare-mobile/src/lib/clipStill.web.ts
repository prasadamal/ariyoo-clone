import { useEffect, useRef, useState } from 'react';
import { getThumbnailAsync } from 'expo-video-thumbnails';

/** In a browser a clip can't be shown as a picture: a still is taken from it first. Undefined until it is there. */
export function useStills(photos: { uri: string; video?: unknown }[]): (photo: { uri: string; video?: unknown }) => string | undefined {
  const [stills, setStills] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());
  const clips = photos.filter(p => p.video).map(p => p.uri).join('\n');
  useEffect(() => {
    for (const uri of clips.split('\n').filter(Boolean)) {
      if (asked.current.has(uri)) continue;
      asked.current.add(uri);
      // No still: the clip's own address, which shows as a plain tile with the play badge.
      getThumbnailAsync(uri, { time: 500, quality: 0.7 }).then(t => t.uri, () => uri).then(still => setStills(prev => ({ ...prev, [uri]: still })));
    }
  }, [clips]);
  return photo => (photo.video ? stills[photo.uri] : photo.uri);
}
