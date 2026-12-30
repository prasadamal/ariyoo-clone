const EDGE = 8;

/** Where a menu begins, counted from the page's left edge: where its button begins, or ending where the button ends, and never off the page. */
export function menuLeft(button: { left: number; right: number }, menu: number, page: number) {
  const from = button.left + menu <= page - EDGE ? button.left : button.right - menu;
  return Math.max(EDGE, Math.min(from, page - EDGE - menu));
}
