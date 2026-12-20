// The "no curve is inside the fixed axis range" test for a VIEW made of several panels (a stack, a facet grid, an x-break
// row, a page grid). One notice for the whole view, and only when EVERY panel hides all of its ink under its own fixed range:
// one panel with a curve in view means the view is not blank, and a panel with no data at all, a text or statistics panel, or
// ink this test cannot follow (lib/rangeHidesAll) means it cannot be sure, so it says nothing. Pure; it never changes a range.

import { fixedRangesHideEverything, type FixedRanges, type InkContext } from "./rangeHidesAll";
import type { PlotPayload } from "./plotdata";

export interface PanelRange {
  /** What the panel draws. Null = a panel with nothing the test can read (a statistics panel, a load in progress): not sure. */
  payload: PlotPayload | null;
  /** The fixed ranges that panel is drawn under. */
  ranges: FixedRanges;
  ctx: InkContext;
}

/** True only when there is at least one panel and every one of them draws nothing inside its own fixed range. */
export function everyPanelHidesEverything(panels: readonly PanelRange[]): boolean {
  return panels.length > 0 && panels.every((p) => p.payload !== null && fixedRangesHideEverything(p.payload, p.ranges, p.ctx));
}
