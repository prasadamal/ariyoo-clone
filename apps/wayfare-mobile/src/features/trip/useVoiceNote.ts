import { useAudioRecorder } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { MAX_VOICE_PER_MOMENT } from '../../lib/momentSort';
import { userMessage } from '../../lib/userMessage';
import { VOICE_NOTE_PRESET, cancelVoiceRecording, startVoiceRecording, stopVoiceRecordingToDraft, type VoiceDraft } from '../../lib/voiceNote';
import { useScreenOn } from '../../ui/useScreenOn';
import { useLeftWhileRecording } from './useLeftWhileRecording';

const MAX_RECORDING_MS = 8 * 60 * 1000;

/**
 * Record, then stop: the voice note waits with the moment until it is saved. One recording at a time across the app (the
 * recorder refuses a second), up to 5 notes a moment, and a recording stops itself after 8 minutes (it is kept) so the file
 * stays small enough to back up. `toggle` answers whether a recording was kept (nothing when there was none to stop).
 */
export function useVoiceNote({ count, onKept }: { /** Notes the moment has already. */ count: number; onKept: (note: VoiceDraft) => void }) {
  const toast = useToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useAudioRecorder(VOICE_NOTE_PRESET);
  // A long recording stops itself (and is kept) so the file stays small enough to back up.
  const autoStop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noAutoStop = () => {
    if (autoStop.current) clearTimeout(autoStop.current);
    autoStop.current = null;
  };

  useEffect(
    () => () => {
      noAutoStop();
      void cancelVoiceRecording(recorder).catch(() => undefined);
    },
    [recorder]
  );

  const toggle = async (): Promise<boolean | undefined> => {
    if (lock.current) return;
    if (!recording && count >= MAX_VOICE_PER_MOMENT) {
      toast(`A moment holds up to ${MAX_VOICE_PER_MOMENT} voice notes.`);
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (!recording) {
        await startVoiceRecording(recorder);
        setRecording(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
        autoStop.current = setTimeout(() => {
          autoStop.current = null;
          toast('Voice notes stop at 8 minutes. This one is kept; tap the mic to record more.');
          void latest.current?.();
        }, MAX_RECORDING_MS);
      } else {
        noAutoStop();
        const note = await stopVoiceRecordingToDraft(recorder);
        setRecording(false);
        onKept(note);
        return true;
      }
    } catch (e) {
      noAutoStop();
      await cancelVoiceRecording(recorder).catch(() => undefined);
      setRecording(false);
      toast(userMessage(e, 'Could not record'));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  // The auto-stop timer calls the latest toggle (it sees the current recording state).
  const latest = useRef<typeof toggle | null>(null);
  latest.current = toggle;
  useScreenOn(recording, 'voice-note');
  useLeftWhileRecording(recording, toggle, kept =>
    toast(kept
      ? 'The voice note stopped when you left Wayfare. What you said until then is kept; tap the mic to record more.'
      : 'The voice note stopped when you left Wayfare and couldn’t be kept. Tap the mic to record it again.')
  );

  return { recording, busy, toggle, latest };
}
