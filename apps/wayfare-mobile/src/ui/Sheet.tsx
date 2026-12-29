import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetTextInput,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, TextInput as RNTextInput, View } from 'react-native';
import { Text } from 'react-native-paper';
import { msSince } from '../lib/phoneClock';
import { DialogTextInput, type TextInput } from './TextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';

// Browser preview only: react-native-web names this helper differently, and the sheet's text box
// calls it when typing ends. Phones have it built in.
if (Platform.OS === 'web') {
  const state = RNTextInput.State as unknown as { currentlyFocusedInput?: () => unknown; currentlyFocusedField?: () => unknown };
  if (state && !state.currentlyFocusedInput && state.currentlyFocusedField) state.currentlyFocusedInput = () => state.currentlyFocusedField?.();
}

/** A tap outside this soon after opening is the second half of a double tap, not a wish to close. */
const DOUBLE_TAP_MS = 400;

/**
 * The sheet follows a finger only once it has gone this far up or down. Without it, the sheet took every
 * swipe on Android, also a sideways one: the rows inside (the days, the kinds of expense) never moved.
 */
const UP_OR_DOWN: [number, number] = [-10, 10];

type SheetProps = {
  visible: boolean;
  /** Called when the person closes the sheet: swiped down, tapped outside, or pressed back. */
  onDismiss: () => void;
  title?: string;
  /** A short line under the title. */
  subtitle?: string;
  children: ReactNode;
};

/**
 * A panel that slides up from the bottom (@gorhom/bottom-sheet), sized to what it holds.
 * Swipe it down, tap outside or press back to close. Typing inside lifts it above the keyboard.
 *
 * Every opening gets a panel of its own. The library reuses one panel for all openings, and when the
 * page refreshed just as it finished closing (saving a plan does both) it left the closed panel behind.
 * The next opening reused that one, which never slides up: the sheet stayed dead until you left the
 * screen. Phones with animations switched off hit this often, the others now and then.
 */
export function Sheet(props: SheetProps) {
  const { visible } = props;
  const [turn, setTurn] = useState(visible ? 1 : 0);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setTurn(turn + 1);
  }
  return turn > 0 ? <Panel key={turn} {...props} /> : null;
}

/** One opening of a sheet: it slides up when it is made, slides away once, and is never used again. */
function Panel({ visible, onDismiss, title, subtitle, children }: SheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useRef<BottomSheetModal>(null);
  // The newest props, for events that arrive between two renders.
  const latest = useRef({ visible, onDismiss });
  latest.current = { visible, onDismiss };
  // While it slides away it keeps showing what it had: the screen has often moved on by then ("Edit plan"
  // turned into "Add to day 1" on its way down). It can't be tapped any more, so nothing is saved twice.
  const shown = useRef({ title, subtitle, children });
  if (visible) shown.current = { title, subtitle, children };
  // Once closed it draws nothing, even if a late refresh puts it back in the library's list.
  const gone = useRef(false);
  const [Frame] = useState(() => function SheetFrame({ children: panel }: { children?: ReactNode }) {
    return gone.current ? null : panel;
  });
  const openedAt = useRef(0);

  useEffect(() => {
    if (!visible) {
      ref.current?.dismiss();
      return;
    }
    const present = () => {
      openedAt.current = Date.now();
      ref.current?.present();
    };
    // Opened while the keyboard is up (you were typing the moment, then tapped ₹ or the pin): the
    // sheet would come up under the open keyboard and never see it "appear", so it wouldn't rise.
    // Put the keyboard away first; the sheet's own box then brings it back and the sheet lifts.
    if (Platform.OS !== 'web' && Keyboard.isVisible()) {
      Keyboard.dismiss();
      const t = setTimeout(present, 220);
      return () => clearTimeout(t);
    }
    present();
  }, [visible]);

  // Android's back button (and Escape in the browser preview) closes the sheet instead of the screen.
  useEffect(() => {
    if (!visible) return;
    const close = () => latest.current.onDismiss();
    if (Platform.OS === 'web') {
      const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  // The dimmed page behind the sheet: a tap on it closes the sheet. Double-tapping a button used to open
  // the sheet and close it again at once, because the second tap landed here.
  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.45}
        pressBehavior="none"
        accessible={false}
        accessibilityRole={null}
        accessibilityLabel={null}
        accessibilityHint={null}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => {
            if (msSince(openedAt.current) > DOUBLE_TAP_MS) latest.current.onDismiss();
          }}
        />
      </BottomSheetBackdrop>
    ),
    []
  );

  return (
    <BottomSheetModal
      ref={ref}
      containerComponent={Frame}
      onDismiss={() => {
        gone.current = true;
        // Closed by the screen itself: it already knows. (By now it may even be opening the next one.)
        if (latest.current.visible) latest.current.onDismiss();
      }}
      enableDynamicSizing
      activeOffsetY={UP_OR_DOWN}
      backdropComponent={backdrop}
      backgroundStyle={{ backgroundColor: colors.surface, borderRadius: 28 }}
      handleIndicatorStyle={{ backgroundColor: colors.outline, width: 40 }}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      // The sheet lifts itself above the keyboard. Android doesn't shrink the screen for the keyboard
      // here (edge-to-edge, and the keyboard controller takes over the window's insets), so with
      // "adjustResize" the sheet waited for a resize that never came and the keyboard covered it.
      android_keyboardInputMode="adjustPan"
      accessibilityLabel={shown.current.title}
    >
      <BottomSheetView
        pointerEvents={visible ? 'auto' : 'none'}
        style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: Math.max(insets.bottom, 12) + 12 }}
      >
        {shown.current.title ? (
          <Text variant="titleLarge" style={{ fontWeight: '800' }} accessibilityRole="header">
            {shown.current.title}
          </Text>
        ) : null}
        {shown.current.subtitle ? <Text style={{ color: colors.muted, marginTop: 2 }}>{shown.current.subtitle}</Text> : null}
        <View style={{ marginTop: shown.current.title || shown.current.subtitle ? 14 : 0 }}>{shown.current.children}</View>
      </BottomSheetView>
    </BottomSheetModal>
  );
}

/** A Paper text box that tells the sheet when it is being typed in, so the sheet rises with the keyboard. */
export function SheetTextInput(props: ComponentProps<typeof TextInput>) {
  return <DialogTextInput {...props} render={p => <BottomSheetTextInput {...(p as ComponentProps<typeof BottomSheetTextInput>)} />} />;
}

export type SheetAction = {
  icon: string;
  label: string;
  onPress: () => void;
  /** Red, for delete and similar. */
  danger?: boolean;
  hint?: string;
};

/** A list of actions in a sheet (in place of a small ⋯ menu): large rows that are easy to hit. */
export function SheetActions({ actions }: { actions: SheetAction[] }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ marginHorizontal: -8 }}>
      {actions.map(a => {
        const fg = a.danger ? colors.danger : colors.onSurface;
        return (
          <Pressable
            key={a.label}
            onPress={a.onPress}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            accessibilityHint={a.hint}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 16,
              minHeight: 54,
              paddingHorizontal: 12,
              borderRadius: 16,
              backgroundColor: pressed ? colors.surfaceVariant : 'transparent',
            })}
          >
            <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: a.danger ? `${colors.danger}1f` : colors.surfaceVariant }}>
              <Icon name={a.icon} size={20} color={a.danger ? colors.danger : colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: fg }}>{a.label}</Text>
              {a.hint ? <Text style={{ color: colors.muted, fontSize: 12 }}>{a.hint}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
