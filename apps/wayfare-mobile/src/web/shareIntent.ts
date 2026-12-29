/** Sharing INTO Wayfare from other apps: a website can't be in an iPhone's share menu. In place of expo-share-intent. */
import type { PropsWithChildren } from 'react';

export const ShareIntentModule = null;
export const ShareIntentProvider = ({ children }: PropsWithChildren) => children;
const nothing = { isReady: true, hasShareIntent: false, shareIntent: {}, resetShareIntent: () => undefined, error: null };
export const useShareIntentContext = () => nothing;
