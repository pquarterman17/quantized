// The parts of the dash list only the Dash control needs (plan item 55): the names Origin gives the kinds, the limits
// the control states and the parser of a typed custom list. The numbers themselves are `lib/dashList.ts`.

import { validDashList } from "./dashList";

/** Every value of `SeriesStyle.line`. */
export const DASH_KINDS = ["solid", "dashed", "dotted", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot", "custom"] as const;
export type DashKind = (typeof DASH_KINDS)[number];

/** The kinds that existed before the list: the export draws them with matplotlib's own pattern (`calc/figure_dash.py`). */
export const LEGACY_DASH_KINDS: readonly DashKind[] = ["solid", "dashed", "dotted"];

/** Most entries a custom list may have, and the longest single length (pt): `validDashList`'s limits. */
export const MAX_DASH_ENTRIES = 8;
export const MAX_DASH_PT = 50;

export const DASH_NAMES: Record<DashKind, string> = {
  solid: "Solid", dashed: "Dash", dotted: "Dot", dashdot: "Dash dot", dashdotdot: "Dash dot dot",
  shortdash: "Short dash", shortdot: "Short dot", shortdashdot: "Short dash dot", custom: "Custom",
};

/** "6 2, 1 2" typed by a user as a list; null if it is not a valid one. */
export function parseDashText(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean).map(Number);
  return validDashList(parts) ? parts : null;
}
