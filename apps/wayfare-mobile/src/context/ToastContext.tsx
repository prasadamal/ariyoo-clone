import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Snackbar } from 'react-native-paper';
import { userMessage } from '../lib/userMessage';

type Toast = { message: string; action?: { label: string; onPress: () => void } };
type Ctx = { toast: (message: string, action?: Toast['action']) => void };

const ToastContext = createContext<Ctx | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  // Each message is a bar of its own (`id`). In a shared one, a message that came while the last was
  // fading out never showed, and one that replaced another had only the time the other had left.
  const [current, setCurrent] = useState<(Toast & { id: number; visible: boolean }) | null>(null);
  const toast = useCallback(
    (message: string, action?: Toast['action']) => setCurrent(last => ({ id: (last?.id ?? 0) + 1, message, action, visible: true })),
    []
  );
  const hide = (id: number) => setCurrent(last => (last?.id === id ? { ...last, visible: false } : last));
  const value = useMemo(() => ({ toast }), [toast]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {current ? (
        <Snackbar
          key={current.id}
          visible={current.visible}
          onDismiss={() => hide(current.id)}
          // With something to tap, long enough to read it and reach the button.
          duration={current.action ? 7000 : 3500}
          action={current.action ? { label: current.action.label, onPress: current.action.onPress } : undefined}
          style={{ marginBottom: 72 }}
        >
          {current.message}
        </Snackbar>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast outside ToastProvider');
  return ctx.toast;
}

/** Runs an async action; if it fails a message says what didn't work (`failed`), and it returns undefined. */
export function useSafeAction() {
  const toast = useToast();
  return useCallback(
    async <T,>(fn: () => Promise<T>, success?: string, failed = 'Something went wrong'): Promise<T | undefined> => {
      try {
        const out = await fn();
        if (success) toast(success);
        return out;
      } catch (e) {
        toast(userMessage(e, failed));
        return undefined;
      }
    },
    [toast]
  );
}
