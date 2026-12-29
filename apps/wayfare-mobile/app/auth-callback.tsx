import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { finishGoogleSignIn } from '../src/lib/googleSignIn';
import { useAppTheme } from '../src/theme';
import { userMessage } from '../src/lib/userMessage';

/** Coming back from Google (web, or when Android opens the return link as a new screen). */
export default function AuthCallback() {
  const { colors } = useAppTheme();
  // Not useURL: with Wayfare already open it misses the link that opened this screen, and the spinner
  // below never ended.
  const url = Linking.useLinkingURL();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const here = Platform.OS === 'web' ? globalThis.location?.href ?? '' : url ?? '';
    if (!here) return;
    // Once signed in, AuthRouteGuard moves on to Journeys (navigating here while the screens are
    // rebuilt for the new account crashed Android before).
    finishGoogleSignIn(here)
      .then(r => r === 'none' && router.replace('/login'))
      .catch(e => setError(userMessage(e, 'Google sign-in did not finish. Try again.')));
  }, [url]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, backgroundColor: colors.background }}>
      {error ? (
        <>
          <Text style={{ textAlign: 'center' }}>{error}</Text>
          <Button mode="contained" onPress={() => router.replace('/login')}>
            Back to sign in
          </Button>
        </>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}
    </View>
  );
}
