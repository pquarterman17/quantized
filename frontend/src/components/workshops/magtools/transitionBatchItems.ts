// Transition temperature over selected worksheets: one table row per worksheet.
//
// What a worksheet means (fail closed): its analysis view, its own X axis as the
// temperature (a declared temperature in K), the response column with the panel's
// channel NAME, the panel's method and smoothing window. A worksheet with two sweeps
// gives two (branch, T, error) groups, in sweep order; more than two are named in a
// warning and not tabulated. A worksheet where the method finds nothing is a row with
// no number and the reason as its warning, never a guess.

import { magneticTransitionTemperature, type TransitionMethod } from "../../../lib/api/magneticTransition";
import { inOrder, summaryXMeta, type SummaryXResult } from "../../../lib/batchSummaryX";
import { ownXKey } from "../../../lib/perSeriesX";
import { columnByName, statsBatchData } from "../../../lib/statsBatchColumns";
import type { DataStruct, Dataset } from "../../../lib/types";
import type { AnalysisBatchOutcome, AnalysisBatchRow } from "../analysisselection/AnalysisBatchControls";
import { transitionProblem } from "./transitionData";

export const TRANSITION_BATCH_HEADERS = [
  "Method", "Branch 1", "T 1 (K)", "Error 1 (K)", "Branch 2", "T 2 (K)", "Error 2 (K)", "Width 10–90 % (K)",
] as const;
const TEXT_COLUMNS = new Set(["Method", "Branch 1", "Branch 2"]);

export async function transitionBatchItem(
  dataset: Dataset, channel: string, method: TransitionMethod, window: number | null,
): Promise<AnalysisBatchOutcome> {
  const data = statsBatchData(dataset);
  const col = columnByName(data, channel);
  if (col < 0) throw new Error(`"${channel}" is the X axis of this worksheet, not a response channel.`);
  const view = { ...dataset, data };
  const problem = transitionProblem(view, null, col);
  if (problem) throw new Error(problem);
  const xCol = ownXKey(view, null, col);
  const temperature: number[] = [];
  const value: number[] = [];
  data.time.forEach((t0, row) => {
    const t = xCol == null ? t0 : data.values[row]![xCol]!;
    const y = data.values[row]![col]!;
    if (Number.isFinite(t) && Number.isFinite(y)) { temperature.push(t); value.push(y); }
  });
  const res = await magneticTransitionTemperature({ temperature, value, methods: [method], window });
  const warnings: string[] = [];
  if (res.branches.length === 0) throw new Error(res.notes[0] ?? "No temperature sweep could be analysed.");
  if (res.branches.length > 2) warnings.push(`${res.branches.length} sweeps: only the first two are in the table.`);
  const cells: (string | number | null)[] = [res.branches[0]!.results[0]!.label];
  let width: number | null = null;
  for (let k = 0; k < 2; k++) {
    const b = res.branches[k];
    const r = b?.results[0];
    if (!b || !r) { cells.push("", null, null); continue; }
    if (!r.ok) warnings.push(`${b.label}: ${r.reason}`);
    // The row's own notes (a window too wide or too narrow, a better method) travel with its number.
    else warnings.push(...(r.notes ?? []).map((n) => `${b.label}: ${n}`));
    cells.push(b.label, r.ok ? r.t ?? null : null, r.ok ? r.err ?? null : null);
    if (r.ok && width === null && r.width != null) width = r.width;
  }
  cells.push(width);
  return { values: cells, warnings };
}

/** The summary worksheet: numbers as numbers, the method and branch names as text columns, X = the chosen value. */
export function transitionSummaryData(inputRows: readonly AnalysisBatchRow[], x: SummaryXResult): DataStruct {
  const rows = inOrder(inputRows, x);
  const num = (v: string | number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : Number.NaN);
  const numeric = TRANSITION_BATCH_HEADERS.map((h, k) => ({ h, k })).filter(({ h }) => !TEXT_COLUMNS.has(h));
  const text: Record<string, string[]> = { Worksheet: rows.map((r) => r.name) };
  TRANSITION_BATCH_HEADERS.forEach((h, k) => { if (TEXT_COLUMNS.has(h)) text[h] = rows.map((r) => String(r.values[k] ?? "")); });
  text["Notes"] = rows.map((r) => r.warning ?? "");
  return {
    time: x.x,
    values: rows.map((r) => numeric.map(({ k }) => num(r.values[k]))),
    labels: numeric.map(({ h }) => h), units: numeric.map(({ h }) => (h.includes("(K)") ? "K" : "")),
    metadata: { source: "mag-transition-batch", x_column_name: "Input", ...summaryXMeta(x), text_columns: text },
  };
}
