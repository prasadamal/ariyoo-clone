import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { TextInput } from '../src/ui/TextInput';
import { useAuth } from '../src/context/AuthContext';
import { PRIVACY_URL, TERMS_URL } from '../src/config';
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
  // Google is the way in; email and password sit behind "Use email instead" (Play reviewers, the
  // automated phone checks, and the rare person who won't use Google). /login?email=1 opens it.
  const params = useLocalSearchParams<{ email?: string }>();
  const [useEmail, setUseEmail] = useState(params.email === '1');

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
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: -4 }}>
          New here? Continuing with Google creates your free account. You confirm you are 18 or older and agree to the{' '}
          <Text style={{ color: colors.primary }} onPress={() => Linking.openURL(TERMS_URL)}>
            Terms of Use
          </Text>{' '}
          and{' '}
          <Text style={{ color: colors.primary }} onPress={() => Linking.openURL(PRIVACY_URL)}>
            Privacy Policy
          </Text>
          .
        </Text>
        {useEmail ? (
          <>
            <OrLine text="or with email" />
            <TextInput
              mode="outlined"
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
            />
            <TextInput
              mode="outlined"
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete="password"
              textContentType="password"
              right={<TextInput.Icon icon={showPassword ? 'eye-off' : 'eye'} onPress={() => setShowPassword(!showPassword)} accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} />}
              onSubmitEditing={submit}
            />
            <Button mode="contained" onPress={submit} loading={loading} disabled={loading || !email || !password} contentStyle={{ height: 50 }} style={{ borderRadius: 26 }}>
              Sign in
            </Button>
            <Link href="/forgot-password" asChild>
              <Button compact style={{ alignSelf: 'center' }}>
                Forgot password?
              </Button>
            </Link>
          </>
        ) : null}
        {backupNotice ? <Notice text={backupNotice} icon="cloud-upload-outline" /> : null}
        {error ? <Notice tone="error" text={error} /> : null}
      </View>
      <View style={{ marginTop: 36, gap: 4, alignItems: 'center' }}>
        <Button mode="outlined" onPress={continueAsGuest} icon="notebook-outline" style={{ alignSelf: 'stretch', borderRadius: 24, borderColor: colors.border }} contentStyle={{ height: 46 }}>
          Just journal for now (no account)
        </Button>
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 6 }}>
          <Text style={{ color: colors.muted }}>New here?</Text>
          <Link href="/register" asChild>
            <Button compact>Sign up</Button>
          </Link>
        </View>
        <Button compact textColor={colors.muted} onPress={() => setUseEmail(v => !v)} labelStyle={{ fontSize: 13, textDecorationLine: 'underline' }}>
          {useEmail ? 'Hide email sign-in' : 'Use email instead'}
        </Button>
      </View>
    </Screen>
  );
}
