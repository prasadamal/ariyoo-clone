import type { ComponentProps } from 'react';
import { Text } from 'react-native-paper';

/**
 * Words that belong to a picture of a fixed size: a card to share, a small copy of the app in the introduction. They keep
 * their size when the phone's text is set larger; otherwise they are cut off or run out of the picture.
 */
export const PictureText = (props: ComponentProps<typeof Text>) => <Text allowFontScaling={false} {...props} />;
