// Applies the side-panel rules (store/panelLayout.ts) to the shell, once, from
// App. Three jobs:
//  - keep useApp's leftCollapsed / rightCollapsed in step with the user's
//    stored choice, or with the automatic rules while the choice is "auto";
//  - notice a hand-made flip of either flag (title-bar button, Ctrl+B, the pin
//    button, a strip icon) and store it as the user's choice, so the rules stop
//    touching that panel (a resized window must not undo it);
//  - open the Inspector as a drop-over when a plot object becomes selected
//    while the Inspector is an automatic strip.

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { panelPrefsSlot } from "../../lib/panelPrefs";
import {
  INSPECTOR_STRIP_BELOW,
  LIBRARY_STRIP_BELOW,
  closePanelOverlay,
  openPanelOverlay,
  usePanelOverlay,
} from "../../store/panelLayout";
import { applyPanelRules, inspectorIsStrip, watchPanelChoices } from "../../store/panelLayoutApply";
import { selectionKey, usePlotSelection } from "../../store/plotSelection";
import { useApp } from "../../store/useApp";

/** Width class of the window: 0 narrow (< 1100), 1 medium (< 1440), 2 wide. A
 *  class, not the width, so a window drag re-renders the shell only when a
 *  threshold is crossed. */
function widthClass(): number {
  const w = typeof window === "undefined" ? 2000 : window.innerWidth;
  return w < LIBRARY_STRIP_BELOW ? 0 : w < INSPECTOR_STRIP_BELOW ? 1 : 2;
}
const CLASS_WIDTH = [LIBRARY_STRIP_BELOW - 1, INSPECTOR_STRIP_BELOW - 1, INSPECTOR_STRIP_BELOW];

function subscribeResize(fn: () => void): () => void {
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
}

/** `inspectorAvailable`: false while the window layout or a docked analysis
 *  window replaces the Inspector (no drop-over to open then). */
export function usePanelLayout(inspectorAvailable: boolean): void {
  const prefs = panelPrefsSlot.use();
  const cls = useSyncExternalStore(subscribeResize, widthClass, () => 2);

  // Automatic strip + a new selection: open the Inspector over the plot.
  const selected = useApp((s) => (s.selectedAnnotationId ? `a:${s.selectedAnnotationId}` : s.selectedShapeId ? `s:${s.selectedShapeId}` : ""));
  const plotSelected = usePlotSelection((s) => selectionKey(s.sel));
  const token = selected || plotSelected;
  // A flip nobody on this page asked the rules for is the user's own.
  useEffect(() => watchPanelChoices(), []);
  useLayoutEffect(() => applyPanelRules(prefs.left, prefs.right, CLASS_WIDTH[cls], token !== ""), [prefs.left, prefs.right, cls, token]);

  // A drop-over of a docked panel has nothing to drop.
  const leftCollapsed = useApp((s) => s.leftCollapsed);
  const rightCollapsed = useApp((s) => s.rightCollapsed);
  const overlay = usePanelOverlay((o) => o.panel);
  useEffect(() => {
    if ((overlay === "left" && !leftCollapsed) || (overlay === "right" && (!rightCollapsed || !inspectorAvailable))) closePanelOverlay();
  }, [overlay, leftCollapsed, rightCollapsed, inspectorAvailable]);

  const lastToken = useRef(token);
  useEffect(() => {
    const was = lastToken.current;
    lastToken.current = token;
    if (!token || token === was) return;
    if (inspectorAvailable && prefs.right === "auto" && inspectorIsStrip()) openPanelOverlay("right");
  }, [token, inspectorAvailable, prefs.right]);
}
