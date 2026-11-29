import { capitalizeWords, suggestUsername } from '../src/lib/names';
import { Image } from 'expo-image';
import { signInWithGoogle } from '../src/lib/googleSignIn';
import { GoogleButton, OrLine } from '../src/ui/GoogleButton';
import { Icon } from '../src/ui/Icon';
import { Link, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Button, Checkbox, HelperText, Text } from 'react-native-paper';
import { TextInput } from '../src/ui/TextInput';
import { PRIVACY_URL, TERMS_URL } from '../src/config';
import { useAuth } from '../src/context/AuthContext';
import { normalizeUsername, usernameAvailable } from '../src/social/profiles';
import { useAppTheme } from '../src/theme';
import { EmptyState } from '../src/ui/EmptyState';
import { Notice } from '../src/ui/Notice';
import { useGuestBackupNotice } from '../src/lib/guestJournal';
import { Screen } from '../src/ui/Screen';

const LOGO = require('../assets/logo-mark.png');

export default function RegisterScreen() {
  const { signUp, continueAsGuest } = useAuth();
  // Opened by "Start a journey" while journaling without an account.
  const { reason, email: emailParam } = useLocalSearchParams<{ reason?: string; email?: string }>();
  // Google first; the email form opens from "Use email instead" (or /register?email=1).
  const [useEmail, setUseEmail] = useState(emailParam === '1');
  const { colors } = useAppTheme();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const usernameFocused = useRef(false);
  // Suggested from your name until you change it yourself; after that it's never replaced.
  const usernameTouched = useRef(false);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [editingUsername, setEditingUsername] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [usernameState, setUsernameState] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'invalid'>('idle');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  // Accounts are for adults: under-18s would need a parent's verifiable consent (DPDP Act, s. 9).
  const [adult, setAdult] = useState(false);
  const backupNotice = useGuestBackupNotice();

  useEffect(() => {
    if (usernameTouched.current) return;
    setUsername(suggestUsername(displayName));
  }, [displayName]);

  useEffect(() => {
    if (!username) {
      setUsernameState('idle');
      return;
    }
    if (!/^[a-z0-9_.]{3,24}$/.test(username)) {
      setUsernameState('invalid');
      return;
    }
    setUsernameState('checking');
    // A slow answer for a name you've since changed must not mark the new name as free.
    let current = true;
    const t = setTimeout(() => {
      usernameAvailable(username)
        .then(ok => current && setUsernameState(ok ? 'ok' : 'taken'))
        .catch(() => current && setUsernameState('idle'));
    }, 400);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [username]);

  const submit = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await signUp(email.trim(), password, displayName.trim(), username);
      if (result.needsConfirmation) setConfirmEmail(email.trim());
    } catch (e: unknown) {
      setError((e as Error).message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  if (confirmEmail) {
    return (
      <Screen>
        <EmptyState
          icon="email-check-outline"
          title="Check your email"
          body={`We sent a confirmation link to ${confirmEmail}. Open it on this phone, then sign in.\n\nNot there in a few minutes? Look in Spam or Promotions.`}
        />
        <Link href="/login?email=1" asChild>
          <Button mode="contained" contentStyle={{ height: 50 }} style={{ borderRadius: 26 }}>
            Back to sign in
          </Button>
        </Link>
        <Button style={{ marginTop: 8 }} onPress={() => setConfirmEmail(null)}>
          Wrong email? Start again
        </Button>
      </Screen>
    );
  }

  // A username is required: it is how people find and add you to a shared trip.
  const valid = displayName.trim().length >= 2 && /.+@.+\..+/.test(email) && password.length >= 8 && usernameState === 'ok' && adult;
  const showUsernameField = editingUsername || usernameState === 'taken' || usernameState === 'invalid';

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

  const legal = (
    <>
      <Text style={{ color: colors.primary }} onPress={() => Linking.openURL(TERMS_URL)}>
        Terms of Use
      </Text>{' '}
      (including our zero-tolerance policy for objectionable content) and the{' '}
      <Text style={{ color: colors.primary }} onPress={() => Linking.openURL(PRIVACY_URL)}>
        Privacy Policy
      </Text>
    </>
  );

  return (
    <Screen>
      <View style={{ paddingTop: 12, gap: 12 }}>
        <Image source={LOGO} style={{ width: 54, height: 32 }} tintColor={colors.primary} contentFit="contain" accessibilityLabel="Wayfare" />
        <Text style={{ fontSize: 28, fontWeight: '900', letterSpacing: -0.5, marginTop: 4 }}>
          {reason === 'journey' ? 'Journeys need an account' : 'Start your travel journal'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6, marginBottom: 6 }}>
          <Icon name="cloud-check-outline" size={18} color={colors.primary} />
          <Text style={{ color: colors.muted, flex: 1 }}>Free. Your moments, photos and voice notes are backed up.</Text>
        </View>
        {backupNotice ? <Notice text={backupNotice} icon="notebook-outline" /> : null}
        <GoogleButton onPress={google} busy={googleBusy} />
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: -4 }}>
          By continuing with Google you confirm you are 18 or older and agree to the {legal}.
        </Text>
        {useEmail ? (
          <>
          <OrLine text="or with email" />
          <TextInput mode="outlined" label="Your name" value={displayName} onChangeText={t => setDisplayName(capitalizeWords(t))} autoComplete="name" maxLength={60} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} error={displayName.length > 0 && displayName.trim().length < 2} />
          {displayName.length > 0 && displayName.trim().length < 2 ? <HelperText type="error" style={{ marginTop: -10 }}>At least 2 letters</HelperText> : null}
          <TextInput
            mode="outlined"
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            ref={emailRef}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            error={email.length > 3 && !/.+@.+\..+/.test(email)}
          />
          {email.length > 3 && !/.+@.+\..+/.test(email) ? <HelperText type="error" style={{ marginTop: -10 }}>That doesn't look like an email address</HelperText> : null}
          <TextInput mode="outlined" label="Password (8+ characters)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" ref={passwordRef} />
          {password.length > 0 && password.length < 8 ? <HelperText type="error" style={{ marginTop: -10 }}>{8 - password.length} more character{8 - password.length === 1 ? '' : 's'} needed</HelperText> : null}
          {showUsernameField ? (
            <View>
              <TextInput
                mode="outlined"
                label="Username"
                value={username}
                onChangeText={t => {
                  // Only typing changes the username: the phone's autofill (filling the email) must not.
                  if (!usernameFocused.current) return;
                  usernameTouched.current = true;
                  setUsername(normalizeUsername(t));
                }}
                onFocus={() => (usernameFocused.current = true)}
                onBlur={() => (usernameFocused.current = false)}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                importantForAutofill="no"
                textContentType="none"
                maxLength={24}
                autoFocus={editingUsername}
                testID="username"
                left={<TextInput.Affix text="@" />}
              />
              <HelperText type={usernameState === 'taken' || usernameState === 'invalid' ? 'error' : 'info'} visible>
                {usernameState === 'taken'
                  ? 'That username is taken'
                  : usernameState === 'invalid'
                    ? '3–24 characters: letters, numbers, dots, underscores'
                    : usernameState === 'ok'
                      ? '✓ Available'
                      : usernameState === 'checking'
                        ? 'Checking…'
                        : 'People use it to add you to a trip'}
              </HelperText>
            </View>
          ) : username ? (
            <Pressable onPress={() => setEditingUsername(true)} accessibilityRole="button" accessibilityLabel={`Your username: ${username}. Change`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}>
              <Text style={{ color: colors.muted }}>Your username:</Text>
              <Text style={{ fontWeight: '800' }}>@{username}</Text>
              {usernameState === 'ok' ? <Icon name="check-circle" size={16} color={colors.success ?? colors.primary} /> : usernameState === 'checking' ? <Text style={{ color: colors.muted }}>…</Text> : null}
              <Text style={{ color: colors.primary, fontWeight: '700' }}> · change</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setAdult(v => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: adult }}
            style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginLeft: -8 }}
          >
            <Checkbox.Android status={adult ? 'checked' : 'unchecked'} onPress={() => setAdult(v => !v)} />
            <Text style={{ flex: 1, marginTop: 8, fontSize: 13, lineHeight: 18 }}>I am 18 or older and agree to the {legal}.</Text>
          </Pressable>
          <Button mode="contained" onPress={submit} loading={loading} disabled={!valid || loading} contentStyle={{ height: 50 }} style={{ borderRadius: 26 }}>
            {reason === 'journey' ? 'Create account and back up' : 'Sign up with email'}
          </Button>
          </>
        ) : null}
        {error ? <Notice tone="error" text={error} /> : null}
      </View>
      <View style={{ marginTop: 36, gap: 4, alignItems: 'center' }}>
        {reason === 'journey' ? null : (
          <Button mode="outlined" onPress={continueAsGuest} icon="notebook-outline" style={{ alignSelf: 'stretch', borderRadius: 24, borderColor: colors.border }} contentStyle={{ height: 46 }}>
            Just journal for now (no account)
          </Button>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 6 }}>
          <Text style={{ color: colors.muted }}>Already have an account?</Text>
          <Link href="/login" asChild>
            <Button compact>Sign in</Button>
          </Link>
        </View>
        <Button compact textColor={colors.muted} onPress={() => setUseEmail(v => !v)} labelStyle={{ fontSize: 13, textDecorationLine: 'underline' }}>
          {useEmail ? 'Hide email sign-up' : 'Use email instead'}
        </Button>
      </View>
    </Screen>
  );
}
