import { useEffect } from 'react';
import { useVideoPlayer, VideoView } from 'expo-video';

/** A clip in the full-screen viewer: plays while it's the one on screen, with the system controls. */
export function VideoClip({ uri, width, height, active }: { uri: string; width: number; height: number; active: boolean }) {
  const player = useVideoPlayer(uri, p => {
    p.loop = false;
  });
  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [active, player]);
  return <VideoView player={player} style={{ width, height }} contentFit="contain" nativeControls />;
}
