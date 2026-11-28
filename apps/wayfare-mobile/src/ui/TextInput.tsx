import { forwardRef, type ComponentProps, type ComponentRef } from 'react';
import { TextInput as PaperTextInput } from 'react-native-paper';

type Props = ComponentProps<typeof PaperTextInput>;

/**
 * Paper's text box draws its label as separate floating text, so a screen reader (TalkBack) would
 * announce only "edit box". This names every box after its label (unless it already has a name).
 */
const Labelled = forwardRef<ComponentRef<typeof PaperTextInput>, Props>(function Labelled(props, ref) {
  const name = typeof props.label === 'string' ? props.label : undefined;
  return <PaperTextInput ref={ref as never} accessibilityLabel={name} {...props} />;
});

export const TextInput = Object.assign(Labelled, { Icon: PaperTextInput.Icon, Affix: PaperTextInput.Affix });
