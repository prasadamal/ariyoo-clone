import { router } from 'expo-router';
import { EmptyState } from './EmptyState';
import { Screen } from './Screen';
import { DEVICE } from '../lib/device';

/**
 * Shown instead of an endless spinner when a journey screen can't open its journey: it was deleted,
 * left, or reading it from the phone failed. Always offers a way back.
 */
export function JourneyGone({ failed = false }: { failed?: boolean }) {
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Screen>
      <EmptyState
        icon={failed ? 'alert-circle-outline' : 'map-marker-off-outline'}
        title={failed ? 'This journey didn’t open' : 'This journey is no longer on this device'}
        body={failed ? `Something went wrong reading it from this ${DEVICE}. Go back and try again.` : 'It may have been deleted, or it belongs to an account that isn’t signed in.'}
        action="Go back"
        onAction={back}
      />
    </Screen>
  );
}
