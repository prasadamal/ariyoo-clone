/** Notifications in a browser (webPush.web.ts). The phone app has its own: nothing here is used there. */
export type WebPushState =
  /** This browser has none. */
  | 'none'
  /** An iPhone in Safari: only Wayfare on the Home Screen gets them. */
  | 'home-screen-first'
  /** Refused in the browser's or phone's settings. */
  | 'blocked'
  | 'possible';

export const webPushState = (): WebPushState => 'none';
/** The browser's own question. Call it straight from a tap: Safari doesn't ask otherwise. */
export const askForWebPush = async (): Promise<boolean> => false;
/** This browser's address for notifications, as the server keeps it. */
export const webPushAddress = async (): Promise<string> => { throw new Error('Only in a browser'); };
/** Ends the address: nothing sent to it arrives any more, also when the server couldn't be told. */
export const endWebPush = async (): Promise<void> => undefined;
