import { useFocusEffect } from 'expo-router';
import * as Updates from 'expo-updates';
import { useCallback, useState } from 'react';
import { Pressable } from 'react-native';
import { Text } from 'react-native-paper';
import { getActiveTripId, getLiveShareState } from '../lib/locationState';
import { useNewVersion } from '../lib/newVersion';
import { useAppTheme } from '../theme';
import { Icon } from '../ui/Icon';

/** A route is recording or a live link is on: neither may miss a position for a new version. */
const underway = async () => Boolean((await getActiveTripId()) || (await getLiveShareState()));

/**
 * "A new version is ready. Restart": one tap, and Wayfare starts again with it. Never by itself, and only on pages where
 * nothing half-written can be open (Journeys and sign-in). Nothing while a route records or a live link is on.
 */
export function NewVersionLine() {
  const { colors } = useAppTheme();
  const ready = useNewVersion();
  const [free, setFree] = useState(false);
  const [restarting, setRestarting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!ready) return;
      let live = true;
      underway().then(on => live && setFree(!on), () => undefined);
      return () => {
        live = false;
      };
    }, [ready])
  );

  if (!ready || !free) return null;

  const restart = async () => {
    setRestarting(true);
    try {
      if (await underway()) setFree(false);
      // The page's own colour while it starts: Expo's cover is white, also in the dark theme.
      else return await Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: colors.background, spinner: { color: colors.primary }, fade: true } });
    } catch {
      // Still the version that was running: the line stays.
    }
    setRestarting(false);
  };

  return (
    <Pressable
      onPress={() => void restart()}
      disabled={restarting}
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      accessibilityLabel="A new version is ready. Restart"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginTop: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.primaryContainer }}
    >
      <Icon name="update" size={18} color={colors.onPrimaryContainer} />
      <Text style={{ flex: 1, color: colors.onPrimaryContainer, fontWeight: '600', fontSize: 13 }}>A new version is ready.</Text>
      <Text style={{ color: colors.primary, fontWeight: '800' }}>{restarting ? 'Restarting…' : 'Restart'}</Text>
    </Pressable>
  );
}
