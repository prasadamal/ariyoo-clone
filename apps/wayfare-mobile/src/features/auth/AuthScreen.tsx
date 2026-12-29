import { Image } from 'expo-image';
import { Link, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Button, Checkbox, HelperText, SegmentedButtons, Text } from 'react-native-paper';
import { NewVersionLine } from '../../components/NewVersionLine';
import { PRIVACY_URL, TERMS_URL } from '../../config';
import { useAuth } from '../../context/AuthContext';
import { appleSignInSupported, signInWithApple } from '../../lib/appleSignIn';
import { signInWithGoogle, signInWithGoogleInBrowser } from '../../lib/googleSignIn';
import { useGuestBackupNotice } from '../../lib/guestJournal';
import { capitalizeWords, suggestUsername } from '../../lib/names';
import { normalizeUsername, usernameAvailable } from '../../social/profiles';
import { useAppTheme } from '../../theme';
import { EmptyState } from '../../ui/EmptyState';
import { AppleButton } from '../../ui/AppleButton';
import { GoogleButton } from '../../ui/GoogleButton';
import { Icon } from '../../ui/Icon';
import { InstallCard } from '../../components/InstallCard';
import { Notice } from '../../ui/Notice';
import { Screen } from '../../ui/Screen';
import { TextInput } from '../../ui/TextInput';
import { FromAriyoo } from '../../ui/FromAriyoo';
import { AuthHero } from './AuthHero';
import { userMessage } from '../../lib/userMessage';
import { openLink } from '../../lib/openLink';
import { DEVICE } from '../../lib/device';

const LOGO = require('../../../assets/logo-mark.png');

type Mode = 'signin' | 'signup';


/**
 * The one welcome screen for signing in and signing up (/login and /register both show it).
 * "Continue with Google" is the same button for new and returning travellers: Google creates the free
 * account the first time and signs you in after that. That is the only way in that people see:
 * using Wayfare without an account is no longer offered (phones that chose it before keep it).
 * Email and password stay for Google Play's reviewers (ariyoo.app/wayfare/review/, store/APP_REVIEW_NOTES.md)
 * and the automated phone checks: they open /login?email=1 (wayfare://login?email=1); nothing in the app
 * links there.
 */
export function AuthScreen({ initial }: { initial: Mode }) {
  const { signIn, signUp } = useAuth();
  const { colors } = useAppTheme();
  const backupNotice = useGuestBackupNotice();
  // reason=journey: opened by "Start a journey" on a phone that journals without an account.
  const { reason, email: emailParam } = useLocalSearchParams<{ reason?: string; email?: string }>();
  const forJourney = reason === 'journey';
  // Only Google Play's reviewers and the automated phone checks open the email form (see above).
  const useEmail = emailParam === '1';
  const [mode, setMode] = useState<Mode>(initial);
  const [googleBusy, setGoogleBusy] = useState(false);
  // Android: after Google's account sheet closes without signing in, offer Google in the browser.
  // Some older phones answer "cancelled" even after an account is picked, with nothing on screen.
  const [offerBrowser, setOfferBrowser] = useState(false);
  // iPhone: "Continue with Apple" sits above Google (App Store guideline 4.8). One sign-in at a time.
  const [appleShown, setAppleShown] = useState(false);
  const [appleBusy, setAppleBusy] = useState(false);
  const signingIn = useRef(false);
  const [error, setError] = useState('');

  // Email form
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState('');
  const [usernameState, setUsernameState] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'invalid'>('idle');
  const [editingUsername, setEditingUsername] = useState(false);
  // Accounts are for adults: under-18s would need a parent's verifiable consent (DPDP Act, s. 9).
  const [adult, setAdult] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const usernameFocused = useRef(false);
  // Suggested from your name until you change it yourself; after that it's never replaced.
  const usernameTouched = useRef(false);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (usernameTouched.current) return;
    setUsername(suggestUsername(displayName));
  }, [displayName]);

  useEffect(() => {
    if (mode !== 'signup' || !username) {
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
  }, [username, mode]);

  useEffect(() => {
    let current = true;
    appleSignInSupported().then(ok => current && setAppleShown(ok), () => undefined);
    return () => {
      current = false;
    };
  }, []);

  const google = async (inBrowser = false) => {
    if (signingIn.current) return;
    signingIn.current = true;
    setGoogleBusy(true);
    setError('');
    try {
      const result = inBrowser ? await signInWithGoogleInBrowser() : await signInWithGoogle();
      if (result === 'cancelled' && Platform.OS === 'android') setOfferBrowser(true);
    } catch (e: unknown) {
      setError(userMessage(e, 'Google sign-in did not finish. Try again.'));
      if (Platform.OS === 'android') setOfferBrowser(true);
    } finally {
      signingIn.current = false;
      setGoogleBusy(false);
    }
  };

  const apple = async () => {
    if (signingIn.current) return;
    signingIn.current = true;
    setAppleBusy(true);
    setError('');
    try {
      await signInWithApple();
    } catch (e: unknown) {
      setError(userMessage(e, 'Apple sign-in did not finish. Try again.'));
    } finally {
      signingIn.current = false;
      setAppleBusy(false);
    }
  };

  const submitSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signIn(email.trim(), password);
    } catch (e: unknown) {
      const msg = userMessage(e, 'Sign in failed');
      setError(/email not confirmed/i.test(msg) ? 'Confirm your email first. Check your inbox for the link.' : msg);
    } finally {
      setLoading(false);
    }
  };

  const submitSignUp = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await signUp(email.trim(), password, displayName.trim(), username);
      if (result.needsConfirmation) setConfirmEmail(email.trim());
    } catch (e: unknown) {
      setError(userMessage(e, 'Could not create the account'));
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
          body={`We sent a confirmation link to ${confirmEmail}. Open it on this ${DEVICE}, then sign in.\n\nNot there in a few minutes? Look in Spam or Promotions.`}
        />
        <Button
          mode="contained"
          contentStyle={{ minHeight: 50 }}
          style={{ borderRadius: 26 }}
          onPress={() => {
            setConfirmEmail(null);
            setMode('signin');
          }}
        >
          Back to sign in
        </Button>
        <Button style={{ marginTop: 8 }} onPress={() => setConfirmEmail(null)}>
          Wrong email? Start again
        </Button>
      </Screen>
    );
  }

  const emailOk = /.+@.+\..+/.test(email);
  const signUpValid = displayName.trim().length >= 2 && emailOk && password.length >= 8 && usernameState === 'ok' && adult;
  const showUsernameField = editingUsername || usernameState === 'taken' || usernameState === 'invalid';
  const link = (label: string, url: string) => (
    <Text style={{ color: colors.primary, fontWeight: '600' }} onPress={() => openLink(url)}>
      {label}
    </Text>
  );

  const emailForm = (
    <View style={{ gap: 12, marginTop: 4 }}>
      <SegmentedButtons
        value={mode}
        onValueChange={v => {
          setMode(v as Mode);
          setError('');
        }}
        buttons={[
          { value: 'signin', label: 'Sign in', icon: 'login' },
          { value: 'signup', label: 'New account', icon: 'account-plus-outline' },
        ]}
      />
      {mode === 'signup' ? (
        <>
          <TextInput mode="outlined" label="Your name" value={displayName} onChangeText={t => setDisplayName(capitalizeWords(t))} autoComplete="name" maxLength={60} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} error={displayName.length > 0 && displayName.trim().length < 2} />
          {displayName.length > 0 && displayName.trim().length < 2 ? <HelperText type="error" style={{ marginTop: -10 }}>At least 2 letters</HelperText> : null}
        </>
      ) : null}
      <TextInput
        mode="outlined"
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        ref={emailRef}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={mode === 'signup' && email.length > 3 && !emailOk}
      />
      {mode === 'signup' && email.length > 3 && !emailOk ? <HelperText type="error" style={{ marginTop: -10 }}>That doesn't look like an email address</HelperText> : null}
      <TextInput
        mode="outlined"
        label={mode === 'signup' ? 'Password (8+ characters)' : 'Password'}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={!showPassword}
        autoComplete={mode === 'signup' ? 'new-password' : 'password'}
        textContentType={mode === 'signup' ? 'newPassword' : 'password'}
        ref={passwordRef}
        right={<TextInput.Icon icon={showPassword ? 'eye-off' : 'eye'} onPress={() => setShowPassword(v => !v)} accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} />}
        onSubmitEditing={mode === 'signin' ? submitSignIn : undefined}
      />
      {mode === 'signup' && password.length > 0 && password.length < 8 ? (
        <HelperText type="error" style={{ marginTop: -10 }}>
          {8 - password.length} more character{8 - password.length === 1 ? '' : 's'} needed
        </HelperText>
      ) : null}

      {mode === 'signin' ? (
        <>
          <Button mode="contained" onPress={submitSignIn} loading={loading} disabled={loading || !email || !password} contentStyle={{ minHeight: 50 }} style={{ borderRadius: 26 }}>
            Sign in
          </Button>
          <Link href="/forgot-password" asChild>
            <Button compact style={{ alignSelf: 'center' }}>
              Forgot password?
            </Button>
          </Link>
        </>
      ) : (
        <>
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
                        : 'Your handle in Wayfare'}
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
          <Pressable onPress={() => setAdult(v => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: adult }} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginLeft: -8 }}>
            <Checkbox.Android status={adult ? 'checked' : 'unchecked'} onPress={() => setAdult(v => !v)} />
            <Text style={{ flex: 1, marginTop: 8, fontSize: 13, lineHeight: 18 }}>
              I am 18 or older and agree to the {link('Terms of Use', TERMS_URL)} (including our zero-tolerance policy for objectionable content) and the {link('Privacy Policy', PRIVACY_URL)}.
            </Text>
          </Pressable>
          <Button mode="contained" onPress={submitSignUp} loading={loading} disabled={!signUpValid || loading} contentStyle={{ minHeight: 50 }} style={{ borderRadius: 26 }}>
            Sign up with email
          </Button>
        </>
      )}
    </View>
  );

  return (
    <Screen contentStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingTop: 28 }}>
      {/* Top: who we are, in one breath. A new version first: it may be the one that puts signing in right. */}
      <View style={{ gap: 10 }}>
        <NewVersionLine />
        <Image source={LOGO} style={{ width: 60, height: 36 }} tintColor={colors.primary} contentFit="contain" accessibilityLabel="Wayfare" />
        <Text style={{ fontSize: 32, lineHeight: 38, fontWeight: '900', letterSpacing: -0.8, marginTop: 6 }}>
          {forJourney ? 'Journeys need an account' : 'Keep your diary safe'}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 16, lineHeight: 22 }}>
          {forJourney
            ? 'Make a free account so your journeys are backed up. Your diary comes with you.'
            : 'Sign in to back up your journeys, photos and voice notes whenever you choose, and get them back if you lose your phone. Nobody else can read them.'}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 14, marginTop: 4 }}>Works with no signal · No feed, no ads</Text>
      </View>

      {/* Middle: a glimpse of what goes in Wayfare, filling the free space (gone on short screens). */}
      {useEmail ? null : <AuthHero />}

      {/* Bottom: the ways in, all the same width, evenly spaced. */}
      <View style={{ gap: 12, marginTop: useEmail ? 32 : 8 }}>
        <InstallCard place="login" />
        {backupNotice ? <Notice text={backupNotice} icon="cloud-upload-outline" /> : null}
        {appleShown ? <AppleButton onPress={apple} busy={appleBusy} /> : null}
        <GoogleButton onPress={() => google()} busy={googleBusy} />
        {offerBrowser ? (
          <Button compact icon="open-in-new" onPress={() => google(true)} disabled={googleBusy} style={{ alignSelf: 'center' }}>
            Sign in with Google in the browser
          </Button>
        ) : null}
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' }}>
          {appleShown ? 'New or returning, use the same button each time.' : "New or returning, it's the same button."} By continuing you confirm you are 18 or older and agree to the {link('Terms', TERMS_URL)} and {link('Privacy Policy', PRIVACY_URL)}.
        </Text>
        {error ? <Notice tone="error" text={error} /> : null}
        {useEmail ? emailForm : null}
        <FromAriyoo style={{ marginTop: 4 }} />
      </View>
    </Screen>
  );
}
