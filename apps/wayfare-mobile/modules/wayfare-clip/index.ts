import { requireOptionalNativeModule } from 'expo';

/** What the phone knows about a clip: its sides as it is shown (turned), and how many bits a second it takes. */
export type ClipLook = { width: number; height: number; durationMs: number; bitrate: number };

type WayfareClipModule = {
  look(uri: string): Promise<ClipLook>;
  /**
   * Writes a smaller copy to `to` and answers its size in bytes. `shortSide` 0: as large as it was. Throws when it can't, with the
   * code ERR_CLIP_STUCK when the phone's video part never gave anything back.
   */
  shrink(from: string, to: string, shortSide: number, bitrate: number): Promise<number>;
  /** Ends the copy that is being written, if any: its shrink() throws. */
  stop(): Promise<void>;
};

/** null on iOS, in a browser, and in Android builds made before the module existed. */
export const WayfareClip = requireOptionalNativeModule<WayfareClipModule>('WayfareClip');
