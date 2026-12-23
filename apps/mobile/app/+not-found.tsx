import { router } from 'expo-router';
import { View } from 'react-native';
import { Button } from 'react-native-paper';
import { radius, useTokens } from '../src/design/tokens';
import { EmptyState } from '../src/design/ui';

// A link to a screen that does not exist. Without this file Expo Router shows a page meant for developers.
export default function NotFound() {
  const { c } = useTokens();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}>
      <EmptyState
        icon="🧭"
        title="We couldn't find that page"
        body="The link may be incomplete or out of date."
        action={<Button mode="contained" onPress={() => router.replace('/')} style={{ borderRadius: radius.md }}>Open Ariyoo</Button>}
      />
    </View>
  );
}
