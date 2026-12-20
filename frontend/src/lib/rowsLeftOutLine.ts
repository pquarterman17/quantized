// The "N of M rows (a excluded rows, b filtered-out rows)" line, for a tool that reads SEVERAL worksheets (or whose
// worksheet is not the active one), one line per worksheet. Same words and counts as the single-worksheet input line
// (lib/analysisInputs: `analysisInputSummary` + `inputRuleSentence`), from the same row-state counts, so a tool without
// its own input resolver still says what it left out (S14 area 1: Batch integrate, Resample, the reflectivity fit).

import type { Dataset } from "./types";
import { rowStateCounts } from "./analysisInputs";
import { analysisView } from "./rowstate";

const rowsOf = (count: number, what: string): string => `${count.toLocaleString()} ${what} row${count === 1 ? "" : "s"}`;

/** "Input: Film.csv · 95 of 200 rows (11 excluded rows, 94 filtered-out rows)": the rows the analysis view keeps.
 *  A worksheet that is still loading says so instead of counting its preview. */
export function rowsLeftOutLine(ds: Dataset, heading = "Input"): string {
  if (ds.pending) return `${heading}: ${ds.name} · the full worksheet is still loading`;
  const total = ds.data.time.length;
  const kept = analysisView(ds).data?.time.length ?? total;
  const { excludedCount, filteredCount } = rowStateCounts(ds);
  const left = excludedCount + filteredCount === 0 ? "" : ` (${rowsOf(excludedCount, "excluded")}, ${rowsOf(filteredCount, "filtered-out")})`;
  return `${heading}: ${ds.name} · ${kept.toLocaleString()} of ${total.toLocaleString()} rows${left}`;
}

/** " (11 excluded rows, 94 filtered-out rows left out)" for a step log, or "" when the worksheet drops no row. */
export function rowsLeftOutSuffix(ds: Dataset): string {
  const { excludedCount, filteredCount } = rowStateCounts(ds);
  const said = [excludedCount && rowsOf(excludedCount, "excluded"), filteredCount && rowsOf(filteredCount, "filtered-out")].filter(Boolean);
  return said.length ? ` (${said.join(", ")} left out)` : "";
}

/** The same line as a sentence for a figure's notice, or null when the worksheet drops no row. `ds` is the sheet the figure
 *  is DRAWN from (already cut to the plot's row window), so the count is the picture's own. */
export function rowsLeftOutNote(ds: Dataset | null | undefined): string | null {
  if (!ds || ds.pending) return null;
  const { excludedCount, filteredCount } = rowStateCounts(ds);
  return excludedCount + filteredCount === 0 ? null : `${rowsLeftOutLine(ds)}.`;
}
