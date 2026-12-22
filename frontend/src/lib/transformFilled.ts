// What a transform does with a SIMS element's FILLED rows (lib/measuredCut): the cells are left blank in what it writes, and the review
// says so. The SIMS tools (`sims`, `simscompare`, `simsalign`) keep the filled cells, as they measure by the element's own depths.

import { analysisData } from "./rowstate";
import { blankFilledCells, filledElementNames } from "./measuredCut";
import type { TransformWarning } from "./transformWarnings";
import type { DataStruct, Dataset } from "./types";

/** The same analysis rows with the filled cells kept: for the SIMS tools, which measure by the element's own depths themselves. */
export const simsRowsOf = (ds: Dataset): DataStruct => analysisData(ds) ?? ds.data;
/** The whole sheet (`.data`) with the cells a SIMS element never measured left blank. */
export const sheetOf = (ds: Dataset): DataStruct => blankFilledCells(ds.data, ds.data, null);

/** The SIMS elements whose filled cells `op` leaves blank, said in one sentence (null: none, or the op measures by its own depths). */
const FILLED_OPS: ReadonlySet<string> = new Set(["transpose", "stack", "unstack", "join", "merge", "algebra", "resample", "average", "dedupe", "fillmissing", "standardize"]);
export function filledBlankWarning(op: string, inputs: readonly Dataset[]): TransformWarning | null {
  if (!FILLED_OPS.has(op)) return null;
  const names = [...new Set(inputs.flatMap((d) => filledElementNames(d.data)))];
  return names.length === 0 ? null : { code: "filled-blank", info: true, columns: names, text: `${names.join(", ")}: measured at depths of its own, so the rows between were filled, not measured; those cells are left blank.` };
}

