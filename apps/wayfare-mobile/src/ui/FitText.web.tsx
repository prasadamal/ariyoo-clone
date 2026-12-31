import { useId, useLayoutEffect, useRef } from 'react';
import { Text } from 'react-native-paper';
import type { FitTextProps } from './FitText';

/**
 * A browser has no "smaller until it fits": a large sum ended in "…", which is another sum. Here the text is measured
 * once it is laid out, and again when its place or the font changes.
 */
export function FitText({ adjustsFontSizeToFit: wanted = true, minimumFontScale: least = 0.4, ...props }: FitTextProps) {
  // Paper's Text gives a ref without the element, so it is found by its id.
  const id = useId();
  // The size set here, and the one written on the element before that.
  const made = useRef<{ size: string; before: string } | null>(null);
  const on = useRef(wanted);
  on.current = wanted;
  const fit = useRef(() => {
    const el = document.getElementById(id);
    if (!el?.clientWidth || !on.current) return;
    if (made.current?.size === el.style.fontSize) el.style.fontSize = made.current.before;
    made.current = null;
    const before = el.style.fontSize;
    const full = parseFloat(getComputedStyle(el).fontSize);
    const tooLong = () => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + full * 0.6;
    if (!tooLong()) return;
    let size = el.scrollWidth > el.clientWidth ? (full * el.clientWidth) / el.scrollWidth : full;
    for (size = Math.max(full * least, Math.floor(size * 2) / 2); ; size -= 0.5) {
      el.style.fontSize = `${size}px`;
      if (size <= full * least || !tooLong()) break;
    }
    made.current = { size: el.style.fontSize, before };
  });
  useLayoutEffect(() => fit.current());
  useLayoutEffect(() => {
    const el = document.getElementById(id);
    if (!el || typeof ResizeObserver === 'undefined') return;
    const again = fit.current;
    const watcher = new ResizeObserver(again);
    watcher.observe(el);
    void document.fonts?.ready.then(again);
    return () => watcher.disconnect();
  }, [id]);
  return <Text nativeID={id} numberOfLines={1} {...props} />;
}
