// The rows an X-window OUTPUT read, as one fingerprint recorded at commit (`parameters.xRangeRows`), so a replay is refused
// exactly when those rows differ and not when something else in the sheet did (owner decision 2026-12-01; pass 29 U1).
//
// What it covers: the SOURCE row of every row the tool read (the analysis view's rows inside the window, so an exclusion,
// un-exclusion, Data Filter change or row insert/delete that moves a row in or out of the window changes it), every value of
// those rows (all channels: the tool may read any of them), the meaning of the columns (labels, units, levels, channel types,
// X name) and the window's own text cells. What it does not cover: any row outside the window, which the tool never read.
//
// Older results carry no such record and keep the stricter whole-view rule (lib/recordedXRangeReplay.ts).
//
// An older release reads `parameters` as an open map and keeps this key, ignoring it: its replay then judges by the whole view,
// which is only STRICTER (never wider), and the result already holds `parameters.xRange`, gated at v10 (RESULT_X_RANGE). So the
// key is classified "kept, safe" and needs no rung of its own. Pure: no store, no React.

import { analysisSchemaHash } from "./analysisResultFreshness";
import { dataFingerprint } from "./dataFingerprint";
import { readRowsView, readSourceRows } from "./readRowsView";
import type { RecordedXRange } from "./savedXRange";
import { textFingerprint } from "./textFingerprint";
import type { Dataset } from "./types";

/** Envelope `parameters` key of the recorded window rows' fingerprint. */
export const X_RANGE_ROWS_PARAM = "xRangeRows";

/** The fingerprint of the rows of `source` inside `range` as the tool reads them now. */
export function xWindowRowsFingerprint(source: Dataset, range: RecordedXRange): string {
  const window = { x: { lo: range.lo, hi: range.hi, ...(range.col !== undefined ? { col: range.col } : {}) } };
  const data = readRowsView(source, window);
  const rows = readSourceRows(source, window);
  let h = 0x811c9dc5;
  for (const row of rows) h = Math.imul(h ^ row, 0x01000193);
  return `${dataFingerprint(data)}:${analysisSchemaHash(data, source)}${textFingerprint(data.metadata)}:${rows.length}.${(h >>> 0).toString(16)}`;
}

/** The recorded fingerprint of `parameters.xRangeRows`, or null when there is none (an older result). */
export function readXWindowRowsFingerprint(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}
