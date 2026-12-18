import * as AppleAuthentication from 'expo-apple-authentication';
import { ActivityIndicator, View } from 'react-native';
import { useAppTheme } from '../theme';

/**
 * Apple's own "Continue with Apple" button (iPhone only; render it only when
 * appleSignInSupported() said yes). Black on light screens, white on dark, the same size and shape
 * as "Continue with Google" so neither way in looks preferred (App Store guideline 4.8).
 */
export function AppleButton({ onPress, busy }: { onPress: () => void; busy?: boolean }) {
  const { dark } = useAppTheme();
  if (busy) {
    return (
      <View style={{ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? '#ffffff' : '#000000' }} accessibilityLabel="Signing in with Apple" accessibilityState={{ busy: true }}>
        <ActivityIndicator color={dark ? '#000000' : '#ffffff'} />
      </View>
    );
  }
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={27}
      style={{ height: 54, width: '100%' }}
      onPress={onPress}
    />
  );
}
