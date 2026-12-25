// Escape from a field of a docked or floating tool window steps out to the
// window's title bar; the next Escape closes (./LayoutToolWindow). The shared
// Escape registry leaves a field's Escape to the field, so this is its own
// listener, after the field's handlers: one that used the key (an edited value
// reverting, an open list) has stopped or claimed it, and nothing happens here.

import { useEffect } from "react";

import { isModalOpen } from "../../../lib/appShortcuts";
import { isElement } from "../../../lib/ownDocument";

export function useFieldStepOut(nodes: readonly (HTMLElement | null)[], stepOut: () => void, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const at = e.target;
      if (e.key !== "Escape" || e.defaultPrevented || e.repeat || e.isComposing || !isElement(at)) return;
      if (!nodes.some((n) => n?.contains(at)) || !at.matches("input, select, textarea, [contenteditable=true]")) return;
      if (isModalOpen() || document.querySelector(".qzk-ctx")) return; // own-document: main-only (a popped-out tool is never enabled)
      e.preventDefault();
      stepOut();
    };
    document.addEventListener("keydown", onKey); // own-document: main-only (as above)
    return () => document.removeEventListener("keydown", onKey); // own-document: main-only (as above)
  });
}
