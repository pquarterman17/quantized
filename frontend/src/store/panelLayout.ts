// Side-panel layout: the automatic defaults and the drop-over state.
//
// A collapsed panel is a 36 px icon strip (leftCollapsed / rightCollapsed in
// useApp keep their meaning: true = strip). A click on a strip icon opens the
// panel as a DROP-OVER above the plot: the grid does not change, so the plot
// does not resize or replot. Click-away, Esc or the pin button ends it; the pin
// docks the panel back as a column.
//
// Automatic defaults (only these two), applied to a panel the user has never
// docked or collapsed by hand:
//   1. narrow window: the Inspector is a strip below 1440 px, both below 1100 px;
//   2. nothing selected (any width): the Inspector is a strip. A new selection
//      docks it again on a wide window, or opens it as a drop-over on a narrow one.
// Pure rules here; the hook that applies them is components/Shell/usePanelLayout.

import { create } from "zustand";

import type { PanelChoice } from "../lib/panelPrefs";

export type Panel = "left" | "right";

/** Window widths (px) below which automatic mode starts a panel as a strip. */
export const LIBRARY_STRIP_BELOW = 1100;
export const INSPECTOR_STRIP_BELOW = 1440;
/** Width of a collapsed panel's icon strip (px); --strip-w in shell.css. */
export const STRIP_WIDTH = 36;

/** Whether `panel` is a strip for this choice at this window width. */
export function resolveCollapsed(choice: PanelChoice, panel: Panel, width: number, hasSelection = true): boolean {
  if (choice === "docked") return false;
  if (choice === "strip") return true;
  if (panel === "right" && !hasSelection) return true;
  return width < (panel === "left" ? LIBRARY_STRIP_BELOW : INSPECTOR_STRIP_BELOW);
}

export interface PanelOverlay {
  /** The panel whose content is dropped over the plot, or null. */
  panel: Panel | null;
  /** An Inspector card (or "Data") to bring to the top; null = the panel as is. */
  section: string | null;
  /** Changes on every open, so asking for the same section again scrolls again. */
  seq: number;
}

export const usePanelOverlay = create<PanelOverlay>(() => ({ panel: null, section: null, seq: 0 }));

/** Drop `panel` over the plot, optionally at one Inspector section. */
export function openPanelOverlay(panel: Panel, section: string | null = null): void {
  usePanelOverlay.setState((o) => ({ panel, section, seq: o.seq + 1 }));
}

export function closePanelOverlay(): void {
  if (usePanelOverlay.getState().panel !== null) usePanelOverlay.setState({ panel: null, section: null });
}

/** Tests only. */
export function resetPanelOverlayForTests(): void {
  usePanelOverlay.setState({ panel: null, section: null, seq: 0 });
}
