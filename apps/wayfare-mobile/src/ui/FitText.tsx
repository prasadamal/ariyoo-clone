import type { ComponentProps } from 'react';
import { Text } from 'react-native-paper';

export type FitTextProps = ComponentProps<typeof Text>;

/** Words or a number on one line (or `numberOfLines`), smaller when they don't fit. In a browser: FitText.web.tsx. */
export const FitText = (props: FitTextProps) => <Text numberOfLines={1} adjustsFontSizeToFit {...props} />;
