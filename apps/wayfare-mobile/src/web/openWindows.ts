/**
 * One Wayfare at a time. Two windows would each work on their own copy of the diary, so the newest one has it and the
 * others say so (keptVfs.js makes sure of it). Coming back to an older window is one tap.
 */
const CHANNEL = 'wayfare-windows';
let gaveWay = false;

function giveWay() {
  if (gaveWay) return;
  gaveWay = true;
  const page = document.createElement('div');
  page.setAttribute('role', 'alertdialog');
  page.setAttribute('aria-modal', 'true');
  page.setAttribute('aria-label', 'Wayfare is open in another window');
  page.style.cssText = 'position:fixed;inset:0;z-index:2147483600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:32px;text-align:center;background:#fff;color:#1c1917;font:16px/1.5 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif';
  const title = document.createElement('h1');
  title.textContent = 'Wayfare is open in another window';
  title.style.cssText = 'margin:0;font-size:20px';
  const text = document.createElement('p');
  text.textContent = 'Your journal is there, with everything you saved.';
  text.style.cssText = 'margin:0;color:#57534e';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Use Wayfare here';
  button.style.cssText = 'min-height:48px;padding:12px 24px;border:0;border-radius:999px;background:#6a01a3;color:#fff;font:600 16px/1.2 inherit;cursor:pointer';
  button.addEventListener('click', () => location.reload());
  page.append(title, text, button);
  document.body.append(page);
  button.focus();
}

export function oneWindowAtATime() {
  const me = `${Date.now()}-${Math.random()}`;
  if (typeof BroadcastChannel === 'function') {
    const channel = new BroadcastChannel(CHANNEL);
    channel.addEventListener('message', event => {
      if (event.data?.opened && event.data.opened !== me) giveWay();
    });
    channel.postMessage({ opened: me });
  }
  // A window that slept through that message hears it from its own database, at the next save.
  const BrowserWorker = globalThis.Worker;
  if (!BrowserWorker) return;
  globalThis.Worker = class extends BrowserWorker {
    constructor(...asked: ConstructorParameters<typeof Worker>) {
      super(...asked);
      this.addEventListener('message', event => {
        if (event.data?.wayfare === 'newer-window') giveWay();
      });
    }
  };
}
