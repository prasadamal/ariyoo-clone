import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth, useCanStartJourney } from '../../src/context/AuthContext';
import { journeysOnly } from '../../src/lib/everyday';
import { listTrips } from '../../src/lib/localDb';
import { loadPins } from '../../src/lib/pins';
import { quickTarget } from '../../src/lib/quickActions';
import { useAppTheme } from '../../src/theme';

/**
 * Where app-icon shortcuts and home-screen widget buttons arrive (wayfare://quick/moment and so on):
 * works out the right journey and moves on to it.
 */
export default function QuickAction() {
  const { colors } = useAppTheme();
  const { action, trip } = useLocalSearchParams<{ action: string; trip?: string }>();
  const { user, guest, offlineMode, loading, journalReady } = useAuth();
  const canStartJourney = useCanStartJourney();

  useEffect(() => {
    if (loading || !journalReady) return;
    let live = true;
    (async () => {
      if (!user && !guest && !offlineMode) {
        router.replace('/');
        return;
      }
      const [trips, pins] = await Promise.all([listTrips().then(journeysOnly), loadPins(user?.id ?? 'guest')]);
      if (!live) return;
      router.replace(quickTarget(String(action), trips, { pins, canStartJourney, tripId: trip ?? null }) as never);
    })().catch(() => router.replace('/(tabs)'));
    return () => {
      live = false;
    };
  }, [action, trip, user?.id, guest, offlineMode, loading, journalReady, canStartJourney]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}
