import { router } from 'expo-router';
import { Button, Text } from 'react-native-paper';
import { useAuth } from '../src/context/AuthContext';
import { AuthScreen } from '../src/features/auth/AuthScreen';
import { useAppTheme } from '../src/theme';
import { Screen } from '../src/ui/Screen';
import { DEVICE } from '../src/lib/device';

/** Sign-in: the welcome screen (Google only; the email form at /login?email=1 is for Google Play's reviewers and the automated checks). */
export default function LoginScreen() {
  const { offlineMode } = useAuth();
  const { colors } = useAppTheme();

  if (offlineMode) {
    return (
      <Screen>
        <Text variant="headlineSmall" style={{ fontWeight: '800' }}>
          Offline journal mode
        </Text>
        <Text style={{ marginVertical: 12, color: colors.muted, lineHeight: 21 }}>
          Cloud backup is unavailable right now. You can still save journeys on this {DEVICE}.
        </Text>
        <Button mode="contained" onPress={() => router.replace('/(tabs)')}>
          Continue
        </Button>
      </Screen>
    );
  }

  return <AuthScreen initial="signin" />;
}
