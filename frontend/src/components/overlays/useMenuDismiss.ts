// What closes an open <ContextMenu> from outside it: a press elsewhere, Escape,
// a scroll or a resize. Split from ./ContextMenu.tsx (component-size ratchet).

import { useEffect, type RefObject } from "react";

import { settleFocus } from "../../lib/focusReturn";
import { ownerWin } from "../../lib/ownDocument";
import { scrollClosesMenu } from "./menuScroll";

export function useMenuDismiss(
  rootRef: RefObject<HTMLDivElement | null>,
  doc: Document,
  /** Where focus goes when the keyboard closes the menu. */
  home: HTMLElement | null,
  onClose: () => void,
  /** The point the menu was asked for: a scroll of what is under it closes the menu. */
  x: number,
  y: number,
  owner?: HTMLElement | null,
): void {
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      // Flyouts are DOM descendants of the root box, so this single guard
      // covers the whole (possibly nested) menu tree.
      const t = e.target as Element;
      // A flyout portaled out of a scrolling root (M7) is not a DOM descendant of the root box.
      if (rootRef.current && !rootRef.current.contains(t) && !owner?.contains(t) && !t.closest?.("[data-qz-flyout]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      // GUI_INTERACTION #9: an open menu OWNS Escape — stop it here so it
      // never also reaches a window-level consumer underneath (e.g. the
      // plot-tool Esc handler reverting the active tool to Pointer as an
      // unrelated side effect of closing this menu).
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        // GUI_INTERACTION #8 / UX-022: back to where the user was, never <body>.
        settleFocus(home, doc);
      }
    };
    const win = ownerWin(doc);
    doc.addEventListener("mousedown", onDown);
    doc.addEventListener("keydown", onKey);
    // Closing under the keyboard must not drop focus on <body>.
    const dismiss = () => {
      if (rootRef.current?.contains(doc.activeElement)) settleFocus(home, doc);
      onClose();
    };
    // The menu's own scrolling (M7) and a scroll of a region it was not opened over do not close it (menuScroll.ts).
    const onScroll = (e: Event) => void (scrollClosesMenu(e.target, x, y) && dismiss());
    win.addEventListener("scroll", onScroll, true);
    win.addEventListener("resize", dismiss);
    return () => {
      doc.removeEventListener("mousedown", onDown);
      doc.removeEventListener("keydown", onKey);
      win.removeEventListener("scroll", onScroll, true);
      win.removeEventListener("resize", dismiss);
    };
  }, [rootRef, onClose, home, doc, owner, x, y]);
}
