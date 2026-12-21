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
  "sans",
]);

/** Drop the pre-picked range and rows from a fresh capture, then carry the user's
 *  own range over from the selection it replaces. An X range is in the units of the
 *  X column it was set against: when the plot's X column changed it is dropped (never
 *  read against another column) and the worksheet's name is returned so the caller
 *  can say so. A row range and picked rows are rows, so they survive. */
export function applyRangePolicy(fresh: AnalysisSelection, held: AnalysisSelection | null): string[] {
  const dropped: string[] = [];
  for (const item of fresh.items) {
    const before = held?.items.find((entry) => entry.datasetId === item.datasetId);
    // A range on a column of the tool's own choosing (rangeCol) is independent of the plot's X: it is kept.
    const ownColumn = before?.rangeCol !== undefined;
    const xChanged = !!before?.range && !ownColumn && before.xKey !== item.xKey;
    if (before && ownColumn) item.rangeCol = before.rangeCol;
    item.range = xChanged ? null : before?.range ?? null;
    if (xChanged) dropped.push(item.datasetId);
    item.rowIds = before?.rowIds ?? null;
    if (before?.rowRange) item.rowRange = before.rowRange; // absent stays absent (a palette-opened tool offers the worksheet's range)
  }
  return dropped;
}
