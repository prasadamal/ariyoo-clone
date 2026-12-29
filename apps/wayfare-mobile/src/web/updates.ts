/** Restarting into a newer version in a browser is a reload: in place of expo-updates (metro.config.js). */
export const isEnabled = true;
/** The day of the build, which reports and Settings show after the version ("1.0.0+20261229"). */
export const updateId = process.env.EXPO_PUBLIC_WEB_BUILD ?? null;
export const runtimeVersion = null;
export const channel = null;
export const createdAt = null;
export const isEmbeddedLaunch = false;
export const useUpdates = () => ({ isUpdatePending: false, downloadedUpdate: undefined });
export const checkForUpdateAsync = async () => ({ isAvailable: false, reason: undefined });
export const fetchUpdateAsync = async () => ({ isNew: false });
export const reloadAsync = async (_options?: object) => window.location.reload();
