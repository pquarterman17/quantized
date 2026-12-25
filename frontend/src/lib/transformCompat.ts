// Steps recorded before a reshape kept its X description (`xMeta`), or before Append and Dataset math left excluded and
// filtered rows out (`rows`), replay as they were recorded. A new step carries both marks.

import { blankFilledCells } from "./measuredCut";
import type { TransformParams } from "./transformRun";
import type { DataStruct, Dataset } from "./types";
import { X_AXIS_KEYS } from "./xAxisMeta";

/** The whole sheet, excluded rows included, with the cells a SIMS element never measured left blank. */
const sheetOf = (ds: Dataset): DataStruct => blankFilledCells(ds.data, ds.data, null);

/** What an Append / Dataset math step reads from each input. */
export const stepRows = (p: { rows?: "analysis" }, analysisRows: (ds: Dataset) => DataStruct): ((ds: Dataset) => DataStruct) =>
  p.rows === "analysis" ? analysisRows : sheetOf;

/** A Stack / Unstack / Join result, without the X description it did not have when an unmarked step was recorded.
 *  (A text-key join always named its row-number X.) */
export function xKept(data: DataStruct, p: { xMeta?: true }): DataStruct {
  if (p.xMeta || data.metadata.join_key === "text") return data;
  const metadata = { ...data.metadata };
  for (const k of X_AXIS_KEYS) delete metadata[k];
  return { ...data, metadata };
}

/** `p` as a NEW step records it. */
export function currentStep<T extends TransformParams>(p: T): T {
  if (p.op === "stack" || p.op === "unstack" || p.op === "join") return { ...p, xMeta: true };
  return p.op === "merge" || p.op === "algebra" ? { ...p, rows: "analysis" } : p;
}
