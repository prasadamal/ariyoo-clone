import { useState } from 'react';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { TextInput } from '../src/ui/TextInput';
import { useAuth } from '../src/context/AuthContext';
import { useAppTheme } from '../src/theme';
import { Notice } from '../src/ui/Notice';
import { Screen } from '../src/ui/Screen';
import { userMessage } from '../src/lib/userMessage';
import { DEVICE } from '../src/lib/device';

export default function ForgotPasswordScreen() {
  const { sendPasswordReset } = useAuth();
  const { colors } = useAppTheme();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  const submit = async () => {
    setState('sending');
    try {
      await sendPasswordReset(email.trim());
      setState('sent');
    } catch (e) {
      setError(userMessage(e, 'Could not send reset email'));
      setState('error');
    }
  };

  return (
    <Screen>
      <Text style={{ color: colors.muted, marginBottom: 16, lineHeight: 21 }}>
        Enter the email you signed up with. We'll send a link to set a new password. Open it on this {DEVICE}.
      </Text>
      <TextInput mode="outlined" label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      {state === 'sent' ? <Notice tone="success" text={`If an account uses that email, a reset link is on its way. Open it on this ${DEVICE} (check Spam too). It works once and expires in an hour.`} /> : null}
      {state === 'error' ? <Notice tone="error" text={error} /> : null}
      <Button mode="contained" style={{ marginTop: 16 }} onPress={submit} loading={state === 'sending'} disabled={!/.+@.+\..+/.test(email) || state === 'sending'}>
        Send reset link
      </Button>
      <View style={{ marginTop: 20 }}>
        <Notice icon="google" text="Signed up with Google? You have no Wayfare password. Go back and tap Continue with Google." />
      </View>
    </Screen>
  );
}
