// The user's choice per side panel (Library, Inspector), the interface look and
// the top bar's row count.
//
// A panel is docked (takes a grid column), a strip (36 px of icons, its content
// dropping over the plot on request) or automatic. Automatic follows the window
// width and the selection (store/panelLayout.ts); the first time the user docks
// or collapses a panel by hand the choice is stored here and the automatic rules
// never touch that panel again, so resizing the window cannot undo it. "Panels:
// automatic" in the View menu clears both choices. Browser-local on purpose: a
// choice made on a big monitor must not follow the user to a laptop.

import { definePrefSlot } from "./prefSlots";

export type PanelChoice = "auto" | "docked" | "strip";
export type PanelLook = "quiet" | "classic";

export interface PanelPrefs {
  left: PanelChoice;
  right: PanelChoice;
  look: PanelLook;
  /** Title bar and menu bar as two rows; off = one merged top bar. */
  separateMenu: boolean;
}

export const PANEL_PREF_DEFAULTS: PanelPrefs = { left: "auto", right: "auto", look: "quiet", separateMenu: false };

const choice = (v: unknown): PanelChoice => (v === "docked" || v === "strip" ? v : "auto");

export const panelPrefsSlot = definePrefSlot(
  "qz.panelPrefs",
  PANEL_PREF_DEFAULTS,
  (raw): PanelPrefs => ({
    left: choice(raw.left),
    right: choice(raw.right),
    look: raw.look === "classic" ? "classic" : "quiet",
    separateMenu: raw.separateMenu === true,
  }),
  { sync: false },
);

/** Store the user's choice for one panel (collapsed = a strip). */
export function recordPanelChoice(panel: "left" | "right", collapsed: boolean): void {
  panelPrefsSlot.save({ ...panelPrefsSlot.load(), [panel]: collapsed ? "strip" : "docked" });
}

/** View ▸ Panels: automatic. */
export function resetPanelChoices(): void {
  panelPrefsSlot.save({ ...panelPrefsSlot.load(), left: "auto", right: "auto" });
}

export function setPanelLook(look: PanelLook): void {
  panelPrefsSlot.save({ ...panelPrefsSlot.load(), look });
}

export function setSeparateMenu(separateMenu: boolean): void {
  panelPrefsSlot.save({ ...panelPrefsSlot.load(), separateMenu });
}
