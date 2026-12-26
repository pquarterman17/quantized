// Which scrolls leave an open context menu up. The menu's own scrolling (M7) does, and so does the Format panel
// scrolling under a menu anchored elsewhere: a right-click selects its object, and the panel then scrolls to that
// object's card. Nothing the menu points at has moved. Any other scroll closes the menu.

import { isElement } from "./ownDocument";

export function scrollKeepsMenu(target: EventTarget | null, x: number, y: number): boolean {
  if (!isElement(target)) return false;
  if (target.closest(".qzk-ctx")) return true;
  const panel = target.closest(".qzk-inspector");
  if (!panel) return false;
  const r = panel.getBoundingClientRect();
  return x < r.left || x > r.right || y < r.top || y > r.bottom;
}
