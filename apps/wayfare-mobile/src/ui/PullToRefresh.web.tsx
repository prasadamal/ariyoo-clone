import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { useAppTheme } from '../theme';

/** How far the ring moves for each point the finger does, how far it goes, and where letting go refreshes. */
const FOLLOWS = 0.45;
const FURTHEST = 96;
const ENOUGH = 60;
const RING = 40;

/**
 * Pull down to refresh in a browser, where React Native's own does nothing. On the Home Screen there is no reload button
 * either. The page stays put, the ring comes down over it. Finger only: with a mouse, the browser's own reload is there.
 */
export function RefreshControl({ refreshing, onRefresh, enabled = true, style, children }: RefreshControlProps & { children?: ReactNode }) {
  const { colors } = useAppTheme();
  const box = useRef<View>(null);
  const [pull, setPull] = useState(0);
  const latest = useRef({ refreshing, onRefresh, enabled });
  useEffect(() => {
    latest.current = { refreshing, onRefresh, enabled };
  });

  useEffect(() => {
    const element = box.current as unknown as HTMLElement | null;
    if (!element) return;
    let from: { x: number; y: number } | null = null;
    let pulling = false;
    let far = 0;
    const atTop = () => ((element.firstElementChild as HTMLElement | null)?.scrollTop ?? 1) <= 0;
    // A list, a map or a drawing inside the page that moves by itself keeps the finger.
    const movesItself = (target: EventTarget | null) => {
      for (let e = target as HTMLElement | null; e && e !== element.firstElementChild; e = e.parentElement) if (e.tagName === 'CANVAS' || e.scrollTop > 0) return true;
      return false;
    };
    const start = (event: TouchEvent) => {
      from = null;
      const now = latest.current;
      if (event.touches.length !== 1 || now.refreshing || !now.enabled || !now.onRefresh || !atTop() || movesItself(event.target)) return;
      from = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      pulling = false;
      far = 0;
    };
    const move = (event: TouchEvent) => {
      if (!from || event.touches.length !== 1) return;
      const down = event.touches[0].clientY - from.y;
      const aside = Math.abs(event.touches[0].clientX - from.x);
      if (!pulling) {
        if (Math.max(Math.abs(down), aside) < 8) return;
        // Sideways or up: something is swiped, or the page is being read.
        if (down <= aside || !atTop()) {
          from = null;
          return;
        }
        pulling = true;
      }
      if (event.cancelable) event.preventDefault();
      far = Math.max(0, Math.min(FURTHEST, down * FOLLOWS));
      setPull(far);
    };
    const end = () => {
      if (pulling && far >= ENOUGH) latest.current.onRefresh?.();
      from = null;
      pulling = false;
      setPull(0);
    };
    element.addEventListener('touchstart', start, { passive: true });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', end);
    return () => {
      element.removeEventListener('touchstart', start);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', end);
    };
  }, []);

  const at = pull || (refreshing ? ENOUGH : 0);
  return (
    <View ref={box} style={style}>
      {children}
      <View
        pointerEvents="none"
        style={[styles.ring, { backgroundColor: colors.surface, borderColor: colors.outlineVariant, opacity: Math.min(1, at / ENOUGH), transform: [{ translateY: at - RING }] }, !pull && styles.settling]}
        accessibilityRole="progressbar"
        accessibilityLabel="Refreshing"
        aria-hidden={!refreshing}
      >
        <ActivityIndicator size="small" color={colors.primary} animating={Boolean(refreshing) || pull >= ENOUGH} hidesWhenStopped={false} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', top: 8, left: '50%', marginLeft: -RING / 2, width: RING, height: RING, borderRadius: RING / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  settling: { transitionProperty: 'transform, opacity', transitionDuration: '180ms' } as object,
});
