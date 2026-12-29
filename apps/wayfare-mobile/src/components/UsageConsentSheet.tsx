import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { flushTelemetry, keepCrashReportsUnlessDecided, needsUsageConsent, setTelemetryEnabled } from '../lib/telemetry';
import { useAppTheme } from '../theme';
import { Sheet } from '../ui/Sheet';
import { DEVICE } from '../lib/device';

/**
 * "Help improve Wayfare?": asked once, after the welcome screens, on a real phone. Usage counts wait
 * for the answer; closing the panel counts as "No thanks". Crash reports stay on either way (the panel
 * says so). Settings can change both any time.
 */
export function UsageConsentSheet() {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const answered = useRef(false);

  useEffect(() => {
    let live = true;
    // A moment after the app opens, so it never lands on top of the first screen as it appears.
    const t = setTimeout(() => {
      needsUsageConsent()
        .then(ask => live && ask && setOpen(true))
        .catch(() => undefined);
    }, 1200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, []);

  const answer = async (yes: boolean) => {
    if (answered.current) return;
    answered.current = true;
    setOpen(false);
    await setTelemetryEnabled(yes).catch(() => undefined);
    await keepCrashReportsUnlessDecided().catch(() => undefined);
    if (yes) void flushTelemetry();
  };

  return (
    <Sheet visible={open} onDismiss={() => void answer(false)} title="Help improve Wayfare?">
      <Text style={{ fontSize: 15, lineHeight: 22 }}>
        Wayfare can send counts like “a moment was added”, so we can see what people use.
      </Text>
      <View style={{ marginTop: 12, gap: 4 }}>
        <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>Never your words, photos, places or money.</Text>
        <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>Tied to a random ID for this {DEVICE}, not to you or your account.</Text>
        <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>Crash reports, with personal details removed, are sent either way so we can fix what breaks.</Text>
      </View>
      <Button mode="contained" onPress={() => void answer(true)} style={{ marginTop: 18, borderRadius: 26 }} contentStyle={{ minHeight: 50 }}>
        Yes, share
      </Button>
      <Button mode="text" textColor={colors.onSurface} onPress={() => void answer(false)} style={{ marginTop: 6 }} contentStyle={{ minHeight: 46 }}>
        No thanks
      </Button>
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 6 }}>You can change both any time in Settings.</Text>
    </Sheet>
  );
}
