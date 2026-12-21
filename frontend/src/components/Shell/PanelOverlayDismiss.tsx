// Ends a side-panel drop-over: Esc (a registered surface, so the innermost open
// surface claims the key and the next Esc goes to what is below), or a press
// anywhere in the app outside the panel and its strip. Presses in menus,
// dialogs, popovers (all rendered outside the app root) and in floating tool
// windows leave it open: an open colour picker belongs to the drop-over.

import { useEffect } from "react";

import { useEscapeSurface } from "../../lib/escapeStack";
import { closePanelOverlay } from "../../store/panelLayout";

const INSIDE = ".qzk-library, .qzk-inspector, .qzk-strip, [data-tool-window], [role=dialog], [role=menu], [role=listbox]";

/** Mounted by App only while a drop-over is open (a lazy chunk: the first open costs one fetch). */
export default function PanelOverlayDismiss() {
  useEscapeSurface("window", () => {
    closePanelOverlay();
    return true;
  });
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target;
      if (!(t instanceof Element) || !t.closest(".qzk-app") || t.closest(INSIDE)) return;
      closePanelOverlay();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, []);
  return <i hidden data-panel-dismiss="" />; // the marker says the handlers are attached
}
