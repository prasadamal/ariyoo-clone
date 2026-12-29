/** The page around Wayfare in a browser: its colours, and the launch screen from public/index.html. */
import { setDialogTheme } from './dialog';

/** The browser's bars and the edges of the page follow Wayfare's own theme, not the phone's. */
export function dressPage(dark: boolean, background: string) {
  setDialogTheme(dark);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.body.style.background = background;
  if (window.innerWidth < 600) root.style.background = background;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
}

let hidden = false;
/** The first screen is on: the launch screen fades out (two frames later, so the screen under it is painted). */
export function endLaunchScreen() {
  if (hidden) return;
  hidden = true;
  const splash = document.getElementById('wf-splash');
  if (!splash) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      splash.classList.add('wf-gone');
      setTimeout(() => splash.remove(), 300);
    })
  );
}
