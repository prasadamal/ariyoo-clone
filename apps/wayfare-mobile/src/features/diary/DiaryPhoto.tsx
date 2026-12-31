import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useEntryPictures } from '../../lib/useEntryPictures';
import { Glass } from '../../ui/Glass';
import { Icon } from '../../ui/Icon';
import { MediaThumb } from '../../ui/MediaThumb';
import { PhotoViewer } from '../../ui/PhotoGrid';
import { DIARY_LINE_HEIGHT, type DiaryTheme } from './diaryThemes';
import { DEVICE } from '../../lib/device';

/**
 * A diary entry's photos: media id → something to show (a file on this phone or a private address), null while that address
 * is on its way. A photo that isn't in the list is nowhere (yet).
 */
export function useEntryPhotos(entryId: string | null, refreshKey = 0): Record<string, string | null> {
  const { pictures } = useEntryPictures(entryId, refreshKey);
  return useMemo(() => Object.fromEntries(pictures.map(p => [p.media.id, p.uri])), [pictures]);
}

/** How tall a photo on the page is: whole ruled lines, so the writing under it stays on the lines. */
export function diaryPhotoHeight(width: number) {
  return Math.max(4, Math.ceil((width * 0.75 + 12) / DIARY_LINE_HEIGHT)) * DIARY_LINE_HEIGHT;
}

type Props = {
  uri: string | null | undefined;
  /** The photo's own width; it sits from `padLeft` (the writing's left edge) to 20 from the right. */
  width: number;
  padLeft: number;
  theme: DiaryTheme;
  first?: boolean;
  /** Today's page: move the photo a line up or down, or take it out. */
  onUp?: (() => void) | null;
  onDown?: (() => void) | null;
  onRemove?: () => void;
};

/** A photo inside the diary's writing, where it was added. Tap to see it full screen. */
export function DiaryPhoto({ uri, width, padLeft, theme, first, onUp, onDown, onRemove }: Props) {
  // The paper covers the ruled lines behind the photo, but not a notebook's margin line.
  const frame = { marginLeft: padLeft - 8, paddingLeft: 8, paddingRight: 20, backgroundColor: theme.paper };
  const [open, setOpen] = useState(false);
  const editable = Boolean(onRemove);
  if (uri === undefined) {
    // The photo's file isn't on this phone (yet): say so on today's page, so it can be taken out.
    if (!editable) return null;
    return (
      <View style={{ ...frame, height: DIARY_LINE_HEIGHT * 2, marginTop: first ? 10 : 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="image-off-outline" size={18} color={theme.faint} />
        <Text style={{ flex: 1, color: theme.faint, fontSize: 13 }}>Photo not on this {DEVICE} yet</Text>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove this photo from the page" hitSlop={8}>
          <Icon name="close" size={18} color={theme.faint} />
        </Pressable>
      </View>
    );
  }
  const height = diaryPhotoHeight(width);
  const button = (icon: string, label: string, onPress: (() => void) | null | undefined) => (
    <Pressable
      onPress={onPress ?? undefined}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      hitSlop={6}
      style={{ padding: 6, opacity: onPress ? 1 : 0.35 }}
    >
      <Icon name={icon} size={18} color="#fff" />
    </Pressable>
  );
  return (
    // The photo takes whole lines of the page, so the writing under it stays on the lines.
    <View style={{ ...frame, height, marginTop: first ? 10 : 0, paddingVertical: 6 }}>
      <Pressable
        onPress={() => setOpen(true)}
        onLongPress={onRemove}
        accessibilityRole="imagebutton"
        accessibilityLabel={`Photo. Tap to enlarge${editable ? ', long press to remove' : ''}.`}
        style={{ flex: 1, borderRadius: 14, overflow: 'hidden' }}
      >
        <MediaThumb uri={uri} style={{ flex: 1 }} transition={150} />
      </Pressable>
      {editable ? (
        <Glass variant="media" radius={999} style={{ position: 'absolute', top: 14, right: 28, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
          {button('arrow-up', 'Move photo up a line', onUp)}
          {button('arrow-down', 'Move photo down a line', onDown)}
          {button('close', 'Remove photo', onRemove)}
        </Glass>
      ) : null}
      <PhotoViewer uris={[uri]} index={open ? 0 : null} onClose={() => setOpen(false)} />
    </View>
  );
}
