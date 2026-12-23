import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { Dialog, Portal } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Typing stays visible. Android apps draw edge to edge now, so the window no longer gets shorter when the
// keyboard opens (docs.expo.dev/guides/keyboard-handling): a screen that does nothing about it keeps its text
// box, and the button below it, behind the keyboard. Every screen and dialog with a text box uses one of these
// three (tests/keyboard.test.cjs checks that).

/** For a screen with something at the bottom (the chat's message box): the whole screen ends where the keyboard starts. */
export function KeyboardRoom({ children, style, offset }: { children: ReactNode; style?: StyleProp<ViewStyle>; offset?: number }) {
  const header = useContext(HeaderHeightContext) ?? 0;
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset ?? header} style={[styles.fill, style]} pointerEvents="box-none">
      {children}
    </KeyboardAvoidingView>
  );
}

/** For a page that scrolls: the box being typed in moves above the keyboard. Takes ScrollView's props. */
export function FormScroll({ children, ...props }: ScrollViewProps) {
  const header = useContext(HeaderHeightContext) ?? 0;
  return (
    // iPhone scrolls to the box by itself (automaticallyAdjustKeyboardInsets). Android does once the page is
    // shorter, so it is made to end at the keyboard.
    <KeyboardAvoidingView enabled={Platform.OS === 'android'} behavior="padding" keyboardVerticalOffset={header} style={styles.fill}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets {...props}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Buttons of a dialog go onto a second line when they do not fit beside each other (small phones, large text). */
export const dialogActions = { flexWrap: 'wrap', rowGap: 4 } as const;

/** A dialog with a text box: it moves above the keyboard, and its middle scrolls when there is not enough room. */
export function FormDialog({ visible, onDismiss, title, actions, children }: { visible: boolean; onDismiss: () => void; title: string; actions: ReactElement[]; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [room, setRoom] = useState(0);
  return (
    <Portal>
      <KeyboardRoom offset={0}>
        <View style={styles.fill} pointerEvents="box-none" onLayout={e => setRoom(e.nativeEvent.layout.height)}>
          <Dialog visible={visible} onDismiss={onDismiss} style={[styles.dialog, room ? { maxHeight: room - insets.top - insets.bottom - 24 } : null]}>
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.ScrollArea style={styles.middle}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.middleContent}>{children}</ScrollView>
            </Dialog.ScrollArea>
            <Dialog.Actions style={dialogActions}>{actions}</Dialog.Actions>
          </Dialog>
        </View>
      </KeyboardRoom>
    </Portal>
  );
}

/** True while the phone's keyboard is up: a bottom bar then needs no room for the system's navigation bar. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dialog: { marginVertical: 12 },
  middle: { borderTopWidth: 0, borderBottomWidth: 0, flexGrow: 0, marginBottom: 0 },
  middleContent: { paddingBottom: 16 },
});
