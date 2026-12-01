// The marginal histogram's "start inside the data" note. A bin start above the smallest value leaves the values
// below it out of the strip (numpy's and Origin's rule); the backend counts them (`below_start`, from
// `calc/statplots_binwidth`) and this is the ONE sentence the field and the status line both show.

import type { MarginalWire } from "./statMarginal";

/** How many values of `axis` lie below its explicit bin start (0: none, or no explicit start). */
export const belowStart = (wire: MarginalWire, axis: "x" | "y"): number => wire.marginals[axis].below_start ?? 0;

export const belowStartText = (axis: "x" | "y", n: number): string =>
  `${n} point${n === 1 ? "" : "s"} below the ${axis} bin start ${n === 1 ? "is" : "are"} not shown`;

/** The status-line note of a settled marginal draw, or null when every point is binned. */
export function marginalBelowNote(wire: MarginalWire): string | null {
  const parts = (["x", "y"] as const).flatMap((a) => (belowStart(wire, a) > 0 ? [belowStartText(a, belowStart(wire, a))] : []));
  return parts.length ? parts.join("; ") : null;
}
