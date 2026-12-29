/** Putting the browser version on the Home Screen (installApp.web.ts). The phone app is there already. */
export type InstallHelp = 'prompt' | 'iphone' | 'iphone-other-browser' | 'android';

export const isStandalone = () => true;
export const useInstallHelp = (): InstallHelp | null => null;
export const promptInstall = async (): Promise<boolean> => false;
