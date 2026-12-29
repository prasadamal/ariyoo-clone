/**
 * The phone's small questions ("Delete this moment?", "Camera or library?") in a browser. React Native's own Alert does
 * nothing at all there, so every one of them was silent. Drawn with plain page elements, above everything else, in the
 * app's colours; works before the first screen is up too.
 */
import type { AlertButton, AlertOptions } from 'react-native';

export type DialogField = { label: string; value?: string; type?: string };
type Look = { background: string; text: string; muted: string; primary: string; danger: string };

const LIGHT: Look = { background: '#ffffff', text: '#1c1917', muted: '#57534e', primary: '#6a01a3', danger: '#b3261e' };
const DARK: Look = { background: '#262029', text: '#f5f5f4', muted: '#cbc4cf', primary: '#d9a5ff', danger: '#ffb4ab' };
let look = LIGHT;
/** ThemeContext says which theme is on. */
export const setDialogTheme = (dark: boolean) => {
  look = dark ? DARK : LIGHT;
};

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string) => {
  const element = document.createElement(tag);
  element.style.cssText = css;
  if (text != null) element.textContent = text;
  return element;
};

/** One question at a time: the next waits until this one is answered. */
let before: Promise<void> = Promise.resolve();

/** Shows it; resolves with the number of the button, or -1 when it was put away without one. */
export function showDialog(title: string, message: string | undefined, buttons: AlertButton[], cancelable: boolean): Promise<number> {
  const answer = before.then(() => draw(title, message, buttons, cancelable));
  before = answer.then(
    () => undefined,
    () => undefined
  );
  return answer;
}

let counter = 0;

function draw(title: string, message: string | undefined, buttons: AlertButton[], cancelable: boolean): Promise<number> {
  return new Promise(resolve => {
    const id = `wayfare-dialog-${++counter}`;
    const from = document.activeElement as HTMLElement | null;
    const font = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
    const cover = make('div', 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.45);opacity:0;transition:opacity .14s ease-out');
    const card = make('div', `box-sizing:border-box;width:100%;max-width:360px;max-height:100%;overflow:auto;border-radius:24px;padding:22px 22px 12px;background:${look.background};color:${look.text};font-family:${font};box-shadow:0 18px 50px rgba(0,0,0,.35)`);
    card.setAttribute('role', 'alertdialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', `${id}-title`);
    const heading = make('h2', 'margin:0 0 8px;font-size:19px;line-height:1.3;font-weight:700', title);
    heading.id = `${id}-title`;
    card.append(heading);
    if (message) {
      const body = make('p', `margin:0 0 6px;font-size:15px;line-height:1.5;white-space:pre-wrap;color:${look.muted}`, message);
      body.id = `${id}-text`;
      card.setAttribute('aria-describedby', body.id);
      card.append(body);
    }
    // Two short answers beside each other; more, or longer ones, below each other.
    const stacked = buttons.length > 2 || buttons.some(b => (b.text ?? '').length > 18);
    const row = make('div', `display:flex;gap:4px;margin-top:12px;${stacked ? 'flex-direction:column;align-items:stretch' : 'justify-content:flex-end'}`);
    const elements = buttons.map((button, i) => {
      const colour = button.style === 'destructive' ? look.danger : button.style === 'cancel' ? look.muted : look.primary;
      const element = make('button', `min-height:44px;padding:8px 14px;border:0;border-radius:999px;background:transparent;color:${colour};font:600 15px/1.3 ${font};cursor:pointer;${stacked ? 'text-align:left' : ''}`, button.text ?? 'OK');
      element.type = 'button';
      element.addEventListener('click', () => close(i));
      return element;
    });
    row.append(...elements);
    card.append(row);
    cover.append(card);

    let closed = false;
    const close = (which: number) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      cover.remove();
      if (from?.isConnected) from.focus?.({ preventScroll: true });
      resolve(which);
    };
    const away = () => {
      const cancel = buttons.findIndex(b => b.style === 'cancel');
      if (cancel >= 0) close(cancel);
      else if (cancelable || buttons.length === 1) close(-1);
    };
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        away();
      } else if (event.key === 'Tab') {
        // The keyboard stays inside the question.
        event.preventDefault();
        const at = elements.indexOf(document.activeElement as HTMLButtonElement);
        elements[(at + (event.shiftKey ? elements.length - 1 : 1)) % elements.length]?.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    cover.addEventListener('click', event => {
      if (event.target === cover) away();
    });
    document.body.append(cover);
    requestAnimationFrame(() => (cover.style.opacity = '1'));
    elements[elements.length - 1]?.focus({ preventScroll: true });
  });
}

/** Same call as React Native's Alert.alert. */
export function alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions): void {
  const shown = buttons?.length ? buttons : [{ text: 'OK' }];
  void showDialog(title, message, shown, options?.cancelable !== false).then(which => {
    if (which < 0) options?.onDismiss?.();
    else shown[which].onPress?.();
  });
}
