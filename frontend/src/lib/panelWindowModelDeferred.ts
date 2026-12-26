// The half of `./panelWindowModel` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./panelWindowModel` re-exports it, so importers name that module.

import { type PanelLayout } from "./panelWindowModel";

export const PANEL_LAYOUTS: readonly PanelLayout[] = ["row", "column", "grid", "overlay"];

/** Validate a persisted panel window's `layout`; malformed/missing falls
 *  back to "grid" (the safest default — never assumes "overlay", which
 *  changes the payload shape, not just the arrangement). */
export function sanitizePanelLayout(v: unknown): PanelLayout {
  return (PANEL_LAYOUTS as readonly string[]).includes(v as string) ? (v as PanelLayout) : "grid";
}
