import { DEVICE } from './device';

/**
 * Deleting an account happens in two parts: the cloud account first, then this phone's copy. They're
 * reported apart, so a file left on the phone never reads as "account not deleted" (it was), and
 * "Try again" only repeats the phone cleanup. Pure, for tests.
 */
export type DeleteStage = 'cloud' | 'phone' | 'done';

export function deleteAccountAlert(stage: DeleteStage, detail?: string): [title: string, message: string] {
  if (stage === 'cloud') {
    return ['Account not deleted yet', detail ?? 'Could not delete the account. Check your connection and try again.'];
  }
  if (stage === 'phone') {
    return [
      'Account deleted',
      `Your Wayfare account, its cloud journals, photos and voice notes have been permanently deleted. Some files are still on this ${DEVICE}. Tap Try again to remove them.`,
    ];
  }
  return ['Account deleted', 'Your Wayfare account, its cloud journals, photos and voice notes have been permanently deleted.'];
}
