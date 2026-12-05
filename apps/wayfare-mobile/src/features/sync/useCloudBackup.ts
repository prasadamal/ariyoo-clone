import { router } from 'expo-router';
import { useCallback } from 'react';
import { Alert, Platform } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useSync } from '../../context/SyncContext';

export const BACKUP_TITLE = 'Back up to the cloud?';
export const BACKUP_BODY =
  'Your journeys, moments, photos, voice notes and routes are saved privately to your Wayfare account, so they are safe if you lose this phone. If you backed up before, your journeys come back too. You can turn this off in Settings.';
export const SIGN_IN_TITLE = 'Back up your journeys?';
export const SIGN_IN_BODY = 'Everything is saved on this phone only. Sign in with Google to back it up to the cloud and share trip links. What you wrote here comes with you.';

/** A yes/no question (the browser preview has no Alert buttons, so it uses confirm there). */
export function ask(title: string, body: string, yes: string, no = 'Not now'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm(`${title}\n\n${body}`));
  return new Promise(resolve =>
    Alert.alert(title, body, [
      { text: no, style: 'cancel', onPress: () => resolve(false) },
      { text: yes, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) })
  );
}

/**
 * Cloud backup on request. `ensureBackup` asks first when backup is off (and turns it on after a
 * yes); without an account it offers Google sign-in. It resolves true only when backup is on.
 */
export function useCloudBackup() {
  const { user, offlineMode } = useAuth();
  const { cloudOn, setCloudOn } = useSync();

  const ensureBackup = useCallback(
    async (why?: { title?: string; body?: string; yes?: string }) => {
      if (offlineMode) return false;
      if (!user) {
        if (await ask(why?.title ?? SIGN_IN_TITLE, SIGN_IN_BODY, 'Sign in')) router.push('/login');
        return false;
      }
      if (cloudOn) return true;
      if (cloudOn === null) return false; // still reading the choice: a second tap will do
      if (!(await ask(why?.title ?? BACKUP_TITLE, why?.body ?? BACKUP_BODY, why?.yes ?? 'Back up'))) return false;
      await setCloudOn(true);
      return true;
    },
    [offlineMode, user, cloudOn, setCloudOn]
  );

  return { cloudOn, ensureBackup, signedIn: Boolean(user) };
}
