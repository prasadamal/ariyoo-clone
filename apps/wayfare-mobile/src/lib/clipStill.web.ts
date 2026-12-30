import { useEffect, useReducer } from 'react';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { whenHere } from '../web/fileSystem';
import { tileOf } from '../web/readyPhotos';

/** A clip's still, by the clip's address: asked for once, wherever it is shown. */
const asked = new Map<string, Promise<void>>();
const stills = new Map<string, string>();
function stillMade(uri: string) {
  if (stills.has(uri)) return undefined;
  if (!asked.has(uri)) {
    // No still: the clip's own address, which shows as a plain tile with the play badge.
    asked.set(uri, getThumbnailAsync(uri, { time: 500, quality: 0.7 }).then(t => t.uri, () => uri).then(still => void stills.set(uri, still)));
  }
  return asked.get(uri);
}

/**
 * In a browser a clip can't be shown as a picture: a still is taken from it first. A photo just picked shows its small picture
 * as soon as that is made (readyPhotos.ts). Undefined until it is there.
 */
export function useStills(photos: { uri: string; video?: unknown }[]): (photo: { uri: string; video?: unknown }) => string | undefined {
  const [, showAgain] = useReducer((n: number) => n + 1, 0);
  const all = photos.map(p => `${p.video ? 'clip' : 'photo'} ${p.uri}`).join('\n');
  useEffect(() => {
    let here = true;
    const show = () => (here ? showAgain() : undefined);
    for (const line of all.split('\n').filter(Boolean)) {
      const uri = line.slice(line.indexOf(' ') + 1);
      void (line.startsWith('clip ') ? stillMade(uri) : whenHere(uri))?.then(show, show);
    }
    return () => {
      here = false;
    };
  }, [all]);
  return photo => (photo.video ? stills.get(photo.uri) : tileOf(photo.uri));
}
