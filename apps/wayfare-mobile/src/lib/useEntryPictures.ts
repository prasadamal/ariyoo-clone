import { useCallback, useEffect, useRef, useState } from 'react';
import { listEntryMedia, type LocalEntryMedia } from './localDb';
import { isAudio, pictureUri } from './media';

/** uri: null while its address is being asked for, '' when there is none (no signal, and never seen here). */
export type EntryPicture = { media: LocalEntryMedia; uri: string | null };

/** The photos and clips among a moment's files that can be shown somewhere: on this phone or in the cloud. */
export const picturesOf = (media: LocalEntryMedia[]) => media.filter(m => !isAudio(m.mime_type) && Boolean(m.local_uri || m.storage_path));

/**
 * A moment's photos and clips. Those on this phone show at once, and the others hold their place from the start: a page
 * doesn't jump when they come. `all`: every file of the moment, also its voice notes.
 */
export function useEntryPictures(entryId: string | null, refreshKey: unknown = 0) {
  const [pictures, setPictures] = useState<EntryPicture[]>([]);
  const [all, setAll] = useState<LocalEntryMedia[]>([]);
  const turn = useRef(0);
  const reload = useCallback(async () => {
    // Asked again meanwhile: only the last answer counts.
    const mine = ++turn.current;
    const media = entryId ? await listEntryMedia(entryId) : [];
    if (mine !== turn.current) return;
    const shown = picturesOf(media);
    setAll(media);
    setPictures(was => shown.map(m => ({ media: m, uri: m.local_uri || was.find(p => p.media.id === m.id)?.uri || null })));
    if (shown.every(m => m.local_uri)) return;
    const uris = await Promise.all(shown.map(m => pictureUri(m)));
    if (mine === turn.current) setPictures(shown.map((m, i) => ({ media: m, uri: uris[i] })));
  }, [entryId]);
  useEffect(() => {
    void reload().catch(() => undefined);
    const turns = turn;
    return () => {
      turns.current += 1;
    };
  }, [reload, refreshKey]);
  return { pictures, all, reload };
}
