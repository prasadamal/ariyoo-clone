import { useMemo, useRef } from 'react';
import { Keyboard } from 'react-native';
import { ON_WEB } from './onTheWeb';

/**
 * Dragging a page closes the keyboard. In a browser "on-drag" counts every scroll, also the browser's own small one that brings
 * the box into view: the keyboard closed while somebody typed. There only a scroll with a finger on the page counts.
 */
export function useDragClosesKeyboard() {
  const finger = useRef(false);
  return useMemo(() => {
    if (!ON_WEB) return { props: { keyboardDismissMode: 'on-drag' as const }, onScroll: (): void => undefined };
    const up = () => void (finger.current = false);
    return {
      props: { onTouchStart: () => void (finger.current = true), onTouchEnd: up, onTouchCancel: up },
      onScroll: (): void => {
        if (finger.current) Keyboard.dismiss();
      },
    };
  }, []);
}
