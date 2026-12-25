/** What a phone calls its own things: an iPhone has Face ID and a passcode, and rates apps in the App Store (pure). */
export function phoneWords(os: string) {
  const iphone = os === 'ios';
  return {
    lockHint: iphone ? 'Face ID, Touch ID or your passcode to open your journal.' : 'Fingerprint, face or phone PIN to open your journal.',
    unlock: iphone ? 'Use Face ID, Touch ID or your passcode to open your travel journal.' : 'Use your fingerprint, face or phone PIN to open your travel journal.',
    lockGone: iphone
      ? 'This iPhone has no passcode any more, so Wayfare can’t check it’s you. Set one up in the iPhone’s Settings, then come back.'
      : 'This phone has no screen lock, fingerprint or face set up any more, so Wayfare can’t check it’s you. Set one up in your phone’s settings, then come back.',
    noLock: iphone ? 'Set a passcode in the iPhone’s Settings first.' : 'Set a screen lock (PIN, pattern, fingerprint or face) on this phone first.',
    lockIcon: iphone ? 'face-recognition' : 'fingerprint',
    /** The check-in reminder: only Android holds reminders back to save battery. */
    lateReminder: iphone ? '' : ' Android may show it a few minutes late.',
  };
}

/** Where "Rate Wayfare" goes. An iPhone without Wayfare's App Store number yet has nowhere to send people (null: no row). */
export function rateLink(os: string, playStoreUrl: string, appStoreId: string): string | null {
  if (os !== 'ios') return playStoreUrl;
  return /^\d+$/.test(appStoreId) ? `https://apps.apple.com/app/id${appStoreId}?action=write-review` : null;
}
