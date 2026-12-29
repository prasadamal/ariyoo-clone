import { useCallback, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { storyCardSignature } from '../../lib/coverLayout';
import { formatDateRange } from '../../lib/format';
import type { LocalTrip } from '../../lib/localDb';
import { STORY_CARD_HEIGHT, STORY_CARD_WIDTH, storyCardIsCurrent, uploadStoryCard } from '../../lib/storyCard';
import { tripCoverPictures } from '../../lib/tripCover';
import { computeTripStats } from '../../lib/tripStats';
import { coverArtFor } from '../../ui/coverArt';
import { StoryCard, type StoryCardContent } from '../../ui/StoryCard';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What the link card shows for a journey, and the signature that says when it must be made again. */
export async function storyCardContent(trip: LocalTrip): Promise<{ content: StoryCardContent; signature: string }> {
  const pictures = await tripCoverPictures(trip, 'share');
  const stats = await computeTripStats(trip.id, trip).catch(() => null);
  const place = [trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · ');
  const line = stats ? [plural(stats.entryCount, 'moment'), stats.photoCount ? plural(stats.photoCount, 'photo') : ''].filter(Boolean).join(' · ') : '';
  const content: StoryCardContent = { title: trip.title, place, line, uris: pictures.uris, points: pictures.points, art: coverArtFor(trip.trip_type, trip.id) };
  // The pictures themselves are named by photo id (a gallery cover by its file), so a new signed link doesn't count as a change.
  const ids = pictures.ids.length ? pictures.ids : pictures.uris.map(u => u.split('/').pop() ?? u);
  return { content, signature: storyCardSignature({ title: trip.title, place: `${place}|${line}`, ids, points: pictures.points, style: pictures.style, total: pictures.total }) };
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Draws a journey's link card out of sight and saves it to the cloud, when the journey has a trip
 * link and the card isn't up to date. Put `maker` anywhere in the screen. makeCard never throws:
 * without a card the link still works, and chats show Wayfare's own picture instead.
 */
export function useStoryCardMaker(): { maker: ReactNode; makeCard: (trip: LocalTrip) => Promise<boolean> } {
  const [job, setJob] = useState<{ key: number; content: StoryCardContent } | null>(null);
  const frame = useRef<View>(null);
  const ready = useRef<(() => void) | null>(null);
  const busy = useRef(false);

  const makeCard = useCallback(async (trip: LocalTrip): Promise<boolean> => {
    const shareId = trip.share_id;
    if (!shareId || trip.visibility !== 'link' || busy.current) return false;
    busy.current = true;
    try {
      const { content, signature } = await storyCardContent(trip);
      if (await storyCardIsCurrent(shareId, signature)) return true;
      const loaded = new Promise<void>(resolve => {
        ready.current = resolve;
      });
      setJob({ key: Date.now(), content });
      // Photos load in well under a second from the phone; a slow signed photo gets 8 seconds.
      await Promise.race([loaded, wait(8000)]);
      await wait(120);
      if (!frame.current) return false;
      const uri = await captureRef(frame, { format: 'jpg', quality: 0.82, result: 'tmpfile', width: STORY_CARD_WIDTH, height: STORY_CARD_HEIGHT });
      await uploadStoryCard(shareId, uri, signature);
      return true;
    } catch {
      return false;
    } finally {
      ready.current = null;
      setJob(null);
      busy.current = false;
    }
  }, []);

  const maker = job ? (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: -10000, top: 0 }}>
      <View ref={frame} collapsable={false}>
        <StoryCard key={job.key} {...job.content} width={600} onReady={() => ready.current?.()} />
      </View>
    </View>
  ) : null;

  return { maker, makeCard };
}
