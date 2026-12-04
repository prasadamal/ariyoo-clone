import { useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';

/**
 * Asks "Discard changes?" before an edit screen with unsaved changes closes (back button, back
 * gesture, ×). Returns `leave`: call it with the navigation to run after a save, so leaving on
 * purpose isn't asked about.
 */
export function useDiscardGuard(dirty: boolean) {
  const navigation = useNavigation();
  const [leaving, setLeaving] = useState(false);
  const next = useRef<(() => void) | null>(null);

  usePreventRemove(dirty && !leaving, ({ data }) => {
    const discard = () => navigation.dispatch(data.action);
    if (Platform.OS === 'web') {
      // The browser preview has no Alert buttons.
      if (typeof window !== 'undefined' && window.confirm('Discard changes? What you changed here isn’t saved.')) discard();
      return;
    }
    Alert.alert('Discard changes?', 'What you changed here isn’t saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: discard },
    ]);
  });

  // Runs once the guard is off (the render after `leave`), so the navigation isn't stopped.
  useEffect(() => {
    if (!leaving || !next.current) return;
    const go = next.current;
    next.current = null;
    go();
  }, [leaving]);

  return useCallback((go: () => void) => {
    next.current = go;
    setLeaving(true);
  }, []);
}
