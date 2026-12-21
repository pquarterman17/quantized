// The store half of the side-panel rules (the pure rules are store/panelLayout.ts):
// writing the strip flags into useApp, and noticing a hand-made flip of them.
// Kept out of the component layer on purpose: the shell hook that drives it
// (components/Shell/usePanelLayout.ts) reads no store state in render.

import { recordPanelChoice, type PanelChoice } from "../lib/panelPrefs";
import { resolveCollapsed } from "./panelLayout";
import { useApp } from "./useApp";

let applying = false;

/** Put the strip flags where the user's choices (or, for "auto", the rules at
 *  this window width) say. Not recorded as a user choice. */
export function applyPanelRules(left: PanelChoice, right: PanelChoice, width: number, hasSelection: boolean): void {
  const want = { leftCollapsed: resolveCollapsed(left, "left", width), rightCollapsed: resolveCollapsed(right, "right", width, hasSelection) };
  const s = useApp.getState();
  if (s.leftCollapsed === want.leftCollapsed && s.rightCollapsed === want.rightCollapsed) return;
  applying = true;
  try {
    useApp.setState(want);
  } finally {
    applying = false;
  }
}

/** Store every flip of a strip flag that `applyPanelRules` did not make as the
 *  user's own choice for that panel. Returns the unsubscribe. */
export function watchPanelChoices(): () => void {
  return useApp.subscribe((s, prev) => {
    if (applying) return;
    if (s.leftCollapsed !== prev.leftCollapsed) recordPanelChoice("left", s.leftCollapsed);
    if (s.rightCollapsed !== prev.rightCollapsed) recordPanelChoice("right", s.rightCollapsed);
  });
}

/** Whether the Inspector is a strip right now. */
export const inspectorIsStrip = (): boolean => useApp.getState().rightCollapsed;
