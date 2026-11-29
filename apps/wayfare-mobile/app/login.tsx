import { Link, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { TextInput } from '../src/ui/TextInput';
import { useAuth } from '../src/context/AuthContext';
import { useAppTheme } from '../src/theme';
import { Image } from 'expo-image';
import { signInWithGoogle } from '../src/lib/googleSignIn';
import { GoogleButton, OrLine } from '../src/ui/GoogleButton';
import { Notice } from '../src/ui/Notice';
import { useGuestBackupNotice } from '../src/lib/guestJournal';
import { Screen } from '../src/ui/Screen';

const LOGO = require('../assets/logo-mark.png');

export default function LoginScreen() {
  const { signIn, offlineMode, continueAsGuest } = useAuth();
  const backupNotice = useGuestBackupNotice();
  const { colors } = useAppTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  if (offlineMode) {
    return (
      <Screen>
        <Text variant="headlineSmall" style={{ fontWeight: '800' }}>
          Offline journal mode
        </Text>
        <Text style={{ marginVertical: 12, color: colors.muted, lineHeight: 21 }}>
          Cloud backup is unavailable right now. You can still save journeys on this phone.
        </Text>
        <Button mode="contained" onPress={() => router.replace('/(tabs)')}>
          Continue
        </Button>
      </Screen>
    );
  }

  const submit = async () => {
    setLoading(true);
    setError('');
    try {
      await signIn(email.trim(), password);
    } catch (e: unknown) {
      const msg = (e as Error).message || 'Sign in failed';
      setError(/email not confirmed/i.test(msg) ? 'Confirm your email first — check your inbox for the link.' : msg);
    } finally {
      setLoading(false);
    }
  };

  const google = async () => {
    setGoogleBusy(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (e: unknown) {
      setError((e as Error).message || 'Google sign-in did not finish. Try again.');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ paddingTop: 24, gap: 12 }}>
        <Image source={LOGO} style={{ width: 54, height: 32 }} tintColor={colors.primary} contentFit="contain" accessibilityLabel="Wayfare" />
        <Text style={{ fontSize: 30, fontWeight: '900', letterSpacing: -0.5, marginTop: 6 }}>Welcome back</Text>
        <Text style={{ color: colors.muted, marginTop: -6, marginBottom: 8 }}>Your journeys are waiting.</Text>
        <GoogleButton onPress={google} busy={googleBusy} />
        <OrLine text="or" />
        <TextInput
          mode="outlined"
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <TextInput
          mode="outlined"
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoComplete="password"
          textContentType="password"
          right={<TextInput.Icon icon={showPassword ? 'eye-off' : 'eye'} onPress={() => setShowPassword(!showPassword)} />}
          onSubmitEditing={submit}
        />
        {backupNotice ? <Notice text={backupNotice} icon="cloud-upload-outline" /> : null}
        {error ? <Notice tone="error" text={error} /> : null}
        <Button mode="contained" onPress={submit} loading={loading} disabled={loading || !email || !password} contentStyle={{ height: 50 }} style={{ borderRadius: 26 }}>
          Sign in
        </Button>
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          <Link href="/forgot-password" asChild>
            <Button compact>Forgot password</Button>
          </Link>
          <Text style={{ color: colors.muted }}>·</Text>
          <Link href="/register" asChild>
            <Button compact>Sign up</Button>
          </Link>
        </View>
      </View>
      <View style={{ marginTop: 36, alignItems: 'center' }}>
        <Button onPress={continueAsGuest} icon="notebook-outline" textColor={colors.muted}>
          Just journal for now (no account)
        </Button>
      </View>
    </Screen>
  );
}
