import { useContext, useLayoutEffect, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AppRegistry, Platform, RootTagContext } from 'react-native';

let newest = 0;
const watchers = new Set<() => void>();
const watch = (changed: () => void) => {
  watchers.add(changed);
  return () => {
    watchers.delete(changed);
  };
};

/** What is in it stays only until a newer window is there. Every window has a number, and the numbers go up. */
export function NewestWindow({ children }: PropsWithChildren) {
  const mine = Number(useContext(RootTagContext));
  const replaced = () => mine < newest;
  const over = useSyncExternalStore(watch, replaced, replaced);
  useLayoutEffect(() => {
    if (mine <= newest) return;
    newest = mine;
    watchers.forEach(changed => changed());
  }, [mine]);
  return over ? null : children;
}

/**
 * One Wayfare at a time. When the size of the text or of the display changes, Android builds the app's window again while
 * the app's code goes on. After two changes right behind each other, React Native starts a window that Android has closed
 * already, and never ends it: a second Wayfare that nobody sees. It took every page change from the one on the screen
 * (expo-router keeps them in one list for both), which stayed on its empty first page until the app was closed.
 * Not for the page that sets up a home-screen widget: that is a window of its own beside the app. Nor while developing,
 * where the red page with an error is one too.
 */
export function oneWindowAtATime() {
  if (Platform.OS !== 'android' || __DEV__) return;
  // Without a wrapper of its own when there is none to give: React Native takes that too, its types don't say so.
  type Provider = Parameters<typeof AppRegistry.setWrapperComponentProvider>[0];
  AppRegistry.setWrapperComponentProvider(((app?: { initialProps?: { widgetInfo?: unknown } }) => (app?.initialProps?.widgetInfo ? null : NewestWindow)) as unknown as Provider);
}
