// An Origin box page that plots the sheet's X column (OverallError `Graph6` to `Graph9`: column A is the first box, then B and C).
// The Y list cannot hold X (`effectiveChannels` drops it), so the page seeds `Dist2Extra.xBoxAt`, the X column's place among the plotted
// columns, and the stage draws it there as channel -1 (every grouping reader already takes -1 for the X column).
//
// Fail closed: the box is added only to a per-channel box / violin / strip plot, only while the saved place is inside the list, and
// never twice. Any other mode, a group-by pick or a stale place draws the Y list as it was.

import type { Dist2Extra } from "../../lib/statDist2Extra";
import { cleanDist2Extra } from "../../lib/statDist2Extra";

/** `plotted` with the X column (-1) inserted at the saved place, or `plotted` itself. */
export function withXBox(plotted: readonly number[], mode: string | undefined, extra: Dist2Extra | undefined): readonly number[] {
  const at = extra ? cleanDist2Extra(extra).xBoxAt : undefined;
  if (at === undefined || (mode !== "box" && mode !== "violin" && mode !== "strip") || at > plotted.length || plotted.includes(-1)) return plotted;
  return [...plotted.slice(0, at), -1, ...plotted.slice(at)];
}
