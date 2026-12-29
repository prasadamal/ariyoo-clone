import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import { Menu as PaperMenu } from 'react-native-paper';

type Props = ComponentProps<typeof PaperMenu>;

/**
 * Paper's menu gives the keyboard back to its button whenever it has closed, and in a browser it also "closes" once when
 * its page opens. A quarter of a second later the button then took the focus from whoever was typing already: the letters
 * were lost, and an iPhone put its keyboard away. So the menu is only there from the first time it is opened.
 */
function QuietMenu(props: Props) {
  const [opened, setOpened] = useState(props.visible);
  if (props.visible && !opened) setOpened(true);
  if (opened || props.visible) return <PaperMenu {...props} />;
  const { anchor } = props;
  return <View collapsable={false}>{anchor && typeof anchor === 'object' && 'x' in anchor ? null : (anchor as React.ReactNode)}</View>;
}

export const Menu = Object.assign(QuietMenu, { Item: PaperMenu.Item });
