// A range-aware tool's live capture and its range. The plot capture used to hand
// every analysis whatever range was lying around (a Live-fit band, an
// integration region, selected worksheet rows). Those are now only OFFERED by the
// shared range section (components/workshops/analysisselection/AnalysisRangeSection);
// a capture for a range tool carries no range of its own, and a re-seed keeps what
// the USER set on the same worksheet (typed, dragged, a template's).

import type { AnalysisSelection } from "../lib/analysisSelection";

/** The tools that show the shared range section. A family lane adds its tool id here
 *  (and nowhere else) when it adopts the section; a tool not listed keeps the plot's
 *  pre-picked range, as before. */
export const RANGE_TOOLS: ReadonlySet<string> = new Set([
  "curvefit",
  "peaks",
  "hysteresis",
  "optical-gap",
  "sims",
  "distribution",
  "outlier-screening",
  "statschooser",
  "multivar",
  "stats-tests",
  "baseline",
  "curve-measure",
  "peakwizard",
  "signal-processing",
  "resample",
  "fit-y-by-x",
  "fit-model",
  "variability",
  "tabulate",
  "time-series",
]);

/** Drop the pre-picked range and rows from a fresh capture, then carry the user's
 *  own range over from the selection it replaces. */
export function applyRangePolicy(fresh: AnalysisSelection, held: AnalysisSelection | null): void {
  for (const item of fresh.items) {
    const before = held?.items.find((entry) => entry.datasetId === item.datasetId);
    item.range = before?.range ?? null;
    item.rowIds = before?.rowIds ?? null;
    if (before?.rowRange) item.rowRange = before.rowRange; // absent stays absent (a palette-opened tool offers the worksheet's range)
  }
}
