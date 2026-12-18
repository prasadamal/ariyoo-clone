import { requireOptionalNativeModule } from 'expo';

type WayfarePrivacyModule = {
  /** Android 13+: hides (true) or shows (false) Wayfare's picture in the app switcher. */
  setRecentsPreviewHidden(hidden: boolean): Promise<boolean>;
};

/** null on iOS, the web preview, and Android builds made before the module existed. */
export const WayfarePrivacy = requireOptionalNativeModule<WayfarePrivacyModule>('WayfarePrivacy');
