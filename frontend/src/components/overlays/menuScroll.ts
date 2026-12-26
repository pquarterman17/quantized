// Which scrolls close an open context menu. The menu is fixed where it was asked for, so a scroll that moves what is
// under that point must close it. A scroll of a region the point is not in moves nothing the menu belongs to: a
// right-click that selects a shape makes the Format panel scroll to its card, and that must not close the menu the
// same click opened. The menu's own scrolling (M7) never closes it.

import { isElement } from "../../lib/ownDocument";

export function scrollClosesMenu(target: EventTarget | null, x: number, y: number): boolean {
  if (!isElement(target)) return true; // the document itself
  if (target.closest(".qzk-ctx")) return false;
  const doc = target.ownerDocument;
  if (target === doc.body || target === doc.documentElement) return true;
  const box = target.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}
