import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../theme';
import { useSafeAction } from '../context/ToastContext';
import { useScreenOn } from '../ui/useScreenOn';
import { Icon } from '../ui/Icon';
import { deleteEntryMedia, listEntryMedia, type LocalEntryMedia } from '../lib/localDb';
import { isAudio, resolveMediaUri } from '../lib/media';
import { clipTime, nextSpeed, transcriptsFor, waveBars } from '../lib/voiceNoteRules';

type Props = {
  entryId: string;
  refreshKey?: number;
  inset?: number;
  canEdit?: boolean;
  /** The moment's voice notes written out, in order (from its text). */
  transcripts?: string[];
};

/**
 * A moment's voice notes as chat-style bubbles: play/pause, a waveform that fills as it plays,
 * the length, a speed chip (1×, 1.5×, 2×) and the first line of what was said ("more" shows all).
 * Long-press a bubble to delete it.
 */
export function EntryVoiceNotes({ entryId, refreshKey = 0, inset = 14, canEdit = true, transcripts = [] }: Props) {
  const { colors } = useAppTheme();
  const tryTo = useSafeAction();
  const [clips, setClips] = useState<LocalEntryMedia[]>([]);
  const [playing, setPlaying] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [pos, setPos] = useState(0);
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const [rate, setRate] = useState(1);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const player = useRef<AudioPlayer | null>(null);
  // Only while it can be heard: one that never loads must not keep the screen on for hours.
  const [heard, setHeard] = useState(false);
  useScreenOn(playing != null && heard, `playing-${entryId}`);

  const load = useCallback(async () => {
    setClips((await listEntryMedia(entryId)).filter(m => isAudio(m.mime_type)));
  }, [entryId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // Each clip's length, read from the file on the phone (cloud-only clips show theirs once played).
  useEffect(() => {
    let alive = true;
    const probes: AudioPlayer[] = [];
    for (const c of clips) {
      if (!c.local_uri || lengths[c.id]) continue;
      try {
        const p = createAudioPlayer({ uri: c.local_uri });
        probes.push(p);
        const done = (d: number) => {
          if (alive && d > 0) setLengths(l => ({ ...l, [c.id]: d }));
          try { p.remove(); } catch { /* already released */ }
        };
        if (p.isLoaded && p.duration > 0) done(p.duration);
        else p.addListener('playbackStatusUpdate', st => st.isLoaded && st.duration > 0 && done(st.duration));
      } catch {
        // No length then; the bubble still plays.
      }
    }
    return () => {
      alive = false;
      for (const p of probes) try { p.remove(); } catch { /* already released */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips]);

  const release = () => {
    const p = player.current;
    player.current = null;
    try {
      p?.remove();
    } catch {
      // already released
    }
  };

  useEffect(() => release, []);

  const stop = () => {
    release();
    setPlaying(null);
    setPaused(false);
    setPos(0);
  };

  const play = async (clip: LocalEntryMedia) => {
    // The same bubble: pause or carry on.
    if (playing === clip.id && player.current) {
      if (paused) player.current.play();
      else player.current.pause();
      setPaused(!paused);
      return;
    }
    stop();
    const uri = await resolveMediaUri(clip);
    if (!uri) {
      Alert.alert('Voice note', 'This clip is not available offline yet. Connect to the internet to play it.');
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const p = createAudioPlayer({ uri });
      player.current = p;
      p.addListener('playbackStatusUpdate', st => {
        if (player.current !== p) return;
        if (st.duration > 0) setLengths(l => (l[clip.id] === st.duration ? l : { ...l, [clip.id]: st.duration }));
        setPos(st.currentTime);
        setHeard(st.playing && !st.isBuffering);
        if (st.didJustFinish) stop();
      });
      if (rate !== 1) p.setPlaybackRate(rate, 'high');
      p.play();
      setPlaying(clip.id);
    } catch {
      stop();
      Alert.alert('Voice note', 'Could not play this clip.');
    }
  };

  const changeSpeed = () => {
    const next = nextSpeed(rate);
    setRate(next);
    try {
      player.current?.setPlaybackRate(next, 'high');
    } catch {
      // Applies from the next play.
    }
  };

  const remove = (clip: LocalEntryMedia) =>
    Alert.alert('Delete voice note?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          tryTo(async () => {
            if (playing === clip.id) stop();
            await deleteEntryMedia(clip.id);
            await load();
          }, undefined, 'Could not delete the voice note. Try again.'),
      },
    ]);

  if (!clips.length) return null;
  const { perClip, extra } = transcriptsFor(clips.length, transcripts);

  return (
    <View style={{ marginTop: 10, paddingHorizontal: inset, gap: 8 }}>
      {clips.map((c, i) => {
        const on = playing === c.id;
        const length = lengths[c.id] ?? 0;
        const progress = on && length ? Math.min(1, pos / length) : 0;
        const bars = waveBars(c.id);
        const said = perClip[i];
        const name = `Voice note${clips.length > 1 ? ` ${i + 1}` : ''}`;
        return (
          <Pressable
            key={c.id}
            onLongPress={canEdit ? () => remove(c) : undefined}
            delayLongPress={350}
            style={{ borderRadius: 18, paddingVertical: 8, paddingLeft: 8, paddingRight: 10, backgroundColor: colors.primaryContainer }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={() => void play(c)}
                accessibilityRole="button"
                accessibilityLabel={`${on && !paused ? 'Pause' : 'Play'} ${name}${length ? `, ${clipTime(length)}` : ''}`}
                accessibilityHint={canEdit ? 'Long-press the note to delete it' : undefined}
                hitSlop={6}
                style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 })}
              >
                <Icon name={on && !paused ? 'pause' : 'play'} size={20} color={colors.onPrimary} />
              </Pressable>
              {/* The waveform fills in as it plays. */}
              <View style={{ flex: 1, height: 28, flexDirection: 'row', alignItems: 'center', gap: 2 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {bars.map((h, b) => (
                  <View
                    key={b}
                    style={{ flex: 1, height: Math.max(4, h * 26), borderRadius: 2, backgroundColor: (b + 0.5) / bars.length <= progress ? colors.primary : `${colors.primary}55` }}
                  />
                ))}
              </View>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.onPrimaryContainer, minWidth: 30, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                {on && pos > 0 ? clipTime(pos) : length ? clipTime(length) : '–:––'}
              </Text>
              <Pressable
                onPress={changeSpeed}
                accessibilityRole="button"
                accessibilityLabel={`Playback speed ${rate} times`}
                hitSlop={6}
                style={{ paddingHorizontal: 7, minHeight: 22, borderRadius: 11, justifyContent: 'center', backgroundColor: `${colors.primary}1f` }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>{`${rate}×`}</Text>
              </Pressable>
            </View>
            {said ? (
              <Pressable onPress={() => setOpen(o => ({ ...o, [c.id]: !o[c.id] }))} accessibilityRole="button" accessibilityHint={open[c.id] ? 'Shows less' : 'Shows all that was said'} style={{ marginTop: 6, marginLeft: 46, flexDirection: 'row', alignItems: 'flex-end' }}>
                <Text style={{ flex: 1, fontStyle: 'italic', fontSize: 13.5, color: colors.onPrimaryContainer }} numberOfLines={open[c.id] ? undefined : 1}>
                  “{said}”
                </Text>
                {!open[c.id] && said.length > 38 ? <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary, marginLeft: 4 }}>more</Text> : null}
              </Pressable>
            ) : null}
          </Pressable>
        );
      })}
      {extra.map((s, i) => (
        <Text key={i} style={{ fontStyle: 'italic', fontSize: 13.5, color: colors.muted }}>
          “{s}”
        </Text>
      ))}
    </View>
  );
}
