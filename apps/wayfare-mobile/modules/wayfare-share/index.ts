import { requireOptionalNativeModule } from 'expo';

type WayfareShareModule = {
  /** Opens Android's share sheet with a picture (a file:// URI in the app's cache) and a caption. */
  shareImageWithText(fileUri: string, text: string, title: string): Promise<boolean>;
};

/** null on iOS, the web preview, and Android builds made before the module existed. */
export const WayfareShare = requireOptionalNativeModule<WayfareShareModule>('WayfareShare');
