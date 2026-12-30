import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import type { ScrollView, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { dropAt, type MomentSort, type SortPhoto } from '../../lib/momentSort';
import { ON_WEB } from '../../lib/onTheWeb';

/** This near the top or bottom of the list, it moves by itself while a photo is held there. */
const EDGE = 72;
const STEP = 9;
const FRAME_MS = 16;

/**
 * A photo held and dragged to another moment. The rows of the list lie under each other, so where the finger is follows from
 * their heights and how far the list has moved. Nothing is measured while dragging, and nothing changes its height then.
 */
export function useSortDrag({ sort, rows, padTop, onDrop }: { sort: MomentSort | null; rows: string[]; padTop: number; onDrop: (photoId: string, to: string | 'new') => void }) {
  const list = useRef<ScrollView>(null);
  const area = useRef<View>(null);
  const [lifted, setLifted] = useState<SortPhoto | null>(null);
  /** The row that takes the photo if it is let go now. */
  const [over, setOver] = useState<string | null>(null);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const heights = useRef(new Map<string, number>());
  const scrolled = useRef(0);
  const frame = useRef({ x: 0, y: 0, height: 0 });
  const inView = useRef(0);
  const held = useRef<{ photo: SortPhoto; x: number; y: number; to: string | 'new' | null; row: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const now = useRef({ sort, rows, onDrop });
  now.current = { sort, rows, onDrop };

  const measure = () => area.current?.measure((_x, _y, _w, height, pageX, pageY) => {
    frame.current = { x: pageX, y: pageY, height };
    follow();
  });

  const lookUnder = () => {
    const h = held.current;
    if (!h || !now.current.sort) return;
    const inside = h.y - frame.current.y;
    const under = inside < 0 || inside > frame.current.height
      ? null
      : dropAt(now.current.sort, h.photo.id, inside + scrolled.current - padTop, now.current.rows.map(key => ({ key, height: heights.current.get(key) ?? 0 })));
    if ((under?.row ?? null) === h.row) return;
    h.row = under?.row ?? null;
    h.to = under?.to ?? null;
    setOver(h.row);
    if (under) void Haptics.selectionAsync().catch(() => undefined);
  };
  const follow = () => {
    const h = held.current;
    if (!h) return;
    x.value = h.x - frame.current.x;
    y.value = h.y - frame.current.y;
    lookUnder();
  };
  const nearEdge = () => {
    const h = held.current;
    if (!h) return;
    const inside = h.y - frame.current.y;
    const step = inside < EDGE ? -STEP : inside > frame.current.height - EDGE ? STEP : 0;
    const all = padTop + now.current.rows.reduce((n, key) => n + (heights.current.get(key) ?? 0), 0);
    const to = Math.max(0, Math.min(scrolled.current + step, all - frame.current.height));
    if (!step || to === scrolled.current) return;
    scrolled.current = to;
    list.current?.scrollTo({ y: to, animated: false });
    lookUnder();
  };

  const end = (drop: boolean) => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setLifted(null);
    setOver(null);
    if (drop && h.to) now.current.onDrop(h.photo.id, h.to);
  };
  const lift = (photo: SortPhoto, atX: number, atY: number) => {
    if (held.current) return;
    held.current = { photo, x: atX, y: atY, to: null, row: null };
    measure();
    follow();
    setLifted(photo);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    timer.current = setInterval(nearEdge, FRAME_MS);
  };
  const move = (atX: number, atY: number) => {
    if (!held.current) return;
    held.current.x = atX;
    held.current.y = atY;
    follow();
  };

  const finish = useRef(end);
  finish.current = end;
  useEffect(() => () => finish.current(false), []);
  // In a browser the page would move along with the finger, and Escape puts the photo back.
  useEffect(() => {
    if (!ON_WEB) return;
    const still = (e: TouchEvent) => {
      if (held.current && e.cancelable) e.preventDefault();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !held.current) return;
      e.stopPropagation();
      finish.current(false);
    };
    document.addEventListener('touchmove', still, { passive: false });
    window.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('touchmove', still);
      window.removeEventListener('keydown', key, true);
    };
  }, []);

  return {
    list, area, lifted, over, x, y, lift, move, end,
    onScroll: (offset: number) => {
      if (!held.current) scrolled.current = offset;
    },
    rowLayout: (key: string, height: number) => void heights.current.set(key, height),
    windowLayout: (height: number) => void (inView.current = height),
    /** Moves the list just as far as a row needs to be seen whole, with `below` of the list covered at its foot. */
    reveal: (key: string, below: number) => {
      const i = now.current.rows.indexOf(key);
      if (i < 0 || held.current || !inView.current) return;
      const top = padTop + now.current.rows.slice(0, i).reduce((n, k) => n + (heights.current.get(k) ?? 0), 0);
      const foot = top + (heights.current.get(key) ?? 0);
      const to = Math.max(0, Math.min(top - 8, Math.max(scrolled.current, foot + below - inView.current)));
      if (Math.abs(to - scrolled.current) > 1) list.current?.scrollTo({ y: to, animated: true });
    },
  };
}
