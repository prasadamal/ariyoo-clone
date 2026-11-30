import { Stack, router } from 'expo-router';
import { View } from 'react-native';
import { EmptyState } from '../src/ui/EmptyState';
import { useAppTheme } from '../src/theme';

/** Shown for links that point nowhere (an old share link, a typo), instead of the developer sitemap. */
export default function NotFound() {
  const { colors } = useAppTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: 'Not found' }} />
      <EmptyState
        icon="map-marker-question-outline"
        title="This page doesn't exist"
        body="The link may be old or mistyped. Your journal is safe."
        action="Go to my journeys"
        onAction={() => router.replace('/')}
      />
    </View>
  );
}
