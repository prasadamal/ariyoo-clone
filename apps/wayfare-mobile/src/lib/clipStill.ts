/** What the writing box shows for a photo or clip that isn't saved yet: on a phone, the file itself (a clip shows its first picture). */
export function useStills(_photos: { uri: string; video?: unknown }[]): (photo: { uri: string; video?: unknown }) => string | undefined {
  return photo => photo.uri;
}
