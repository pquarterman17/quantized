// The half of `./useLazyPlotParts` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./useLazyPlotParts` re-exports it, so importers name that module.

import { useState } from "react";
import type { AxisFormat } from "../../lib/types";
import { useLazyPlotParts, type LazyDecorNeeds } from "./useLazyPlotParts";

/** `useLazyPlotParts` for a renderer that rebuilds on a counter (the
 *  multi-panel stage): the counter, bumped each time a needed part lands. */
export function useLazyPlotEpoch(
  fmts: readonly (AxisFormat | null | undefined)[],
  tool: string,
  decor?: LazyDecorNeeds,
): number {
  const [epoch, setEpoch] = useState(0);
  useLazyPlotParts(fmts, tool, () => setEpoch((e) => e + 1), decor);
  return epoch;
}
