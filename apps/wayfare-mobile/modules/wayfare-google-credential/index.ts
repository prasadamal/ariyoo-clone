import { requireOptionalNativeModule } from 'expo';

/** What the native "Continue with Google" sheet answered (android/…/GoogleCredentialModule.kt). */
export type NativeGoogleResult =
  | { status: 'signed-in'; idToken: string; rawNonce: string }
  /** message: Google's reason; some setup problems arrive as a cancel (googleNativeRules.ts). */
  | { status: 'cancelled'; message?: string }
  | { status: 'failed'; code: string; message: string };

type GoogleCredentialModule = { signIn(webClientId: string): Promise<NativeGoogleResult> };

/** null on iOS, the web preview, and Android builds made before the module existed. */
export const WayfareGoogleCredential = requireOptionalNativeModule<GoogleCredentialModule>('WayfareGoogleCredential');
