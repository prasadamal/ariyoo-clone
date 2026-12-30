import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Menu as PaperMenu } from 'react-native-paper';
import { menuLeft } from './menuPlace';

type Props = ComponentProps<typeof PaperMenu>;

/**
 * Paper's menu gives the keyboard back to its button whenever it has closed, and in a browser it also "closes" once when
 * its page opens. A quarter of a second later the button then took the focus from whoever was typing already: the letters
 * were lost, and an iPhone put its keyboard away. So the menu is only there from the first time it is opened.
 *
 * On a wide screen Wayfare is a column in the middle. Paper counts from the window's edge, so a menu opened beside the
 * column instead of at its button: there its place is worked out here.
 */
function QuietMenu(props: Props) {
  const [opened, setOpened] = useState(props.visible);
  const [left, setLeft] = useState<number | null>(null);
  const button = useRef<View>(null);
  if (props.visible && !opened) setOpened(true);
  const { anchor } = props;
  const placed = anchor && typeof anchor === 'object' && 'x' in anchor;
  if (!opened && !props.visible) return <View collapsable={false}>{placed ? null : (anchor as ReactNode)}</View>;
  const place = (e: LayoutChangeEvent) => {
    const page = document.body.getBoundingClientRect();
    const at = (button.current as unknown as HTMLElement | null)?.getBoundingClientRect();
    if (placed || !at || page.width >= window.innerWidth) return setLeft(null);
    setLeft(menuLeft({ left: at.left - page.left, right: at.right - page.left }, e.nativeEvent.layout.width, page.width));
  };
  return (
    <View ref={button} collapsable={false}>
      <PaperMenu {...props} style={[props.style, left == null ? null : { left }]}>
        <View onLayout={place}>{props.children}</View>
      </PaperMenu>
    </View>
  );
}

export const Menu = Object.assign(QuietMenu, { Item: PaperMenu.Item });
