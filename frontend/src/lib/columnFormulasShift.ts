// Re-letter a data column's kept formulas (lib/columnFormulas.ts) after a column was removed, inserted or moved. Apart from
// lib/columnFormulas.ts because it needs lib/formulaRename.ts, which belongs to the lazy column-structure chunk.

import type { ColumnShift } from "./channelRemap";
import type { ColumnFormulas } from "./columnFormulas";
import { rewriteFormulaExpr } from "./formulaRename";
import type { Dataset } from "./types";

/** The formulas (already moved to their new keys: `remapKeyedRecord`) with their texts re-lettered after a column was
 *  removed, inserted or moved, the way a computed column's is. A formula reading the removed column is set to "never" with
 *  its old text: the values stay (deleting a source after calculating is a common step) and nothing reads whatever slid into
 *  the letter. */
function relabelColumnFormulas(cf: ColumnFormulas | undefined, shift: ColumnShift): ColumnFormulas | undefined {
  if (!cf) return cf;
  const out: ColumnFormulas = {};
  for (const [k, f] of Object.entries(cf)) {
    const r = rewriteFormulaExpr(f.expr, shift);
    // It read the removed column: the values stay, the formula stays as a description and is never run again.
    out[Number(k)] = r.ok ? { ...f, expr: r.expr } : { ...f, mode: "never" };
  }
  return out;
}

/** `d` (its `colFormulas` already moved to their new keys by `remapDatasetChannels`) with their texts re-lettered for `shift`. */
export function relabelKept(d: Dataset, shift: ColumnShift): Dataset {
  return d.colFormulas ? { ...d, colFormulas: relabelColumnFormulas(d.colFormulas, shift) } : d;
}
