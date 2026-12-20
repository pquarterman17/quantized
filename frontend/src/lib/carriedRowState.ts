// The row state a ROW-ALIGNED output worksheet inherits from its source (the Magnetometry tools write one output row per
// source row). An excluded row stays excluded one step later; a row the Data filter drops does too. The filter itself is
// NOT copied: its predicates name the source's columns, which the output does not have, so filtered-out rows become
// manual exclusions and `note` says so. Pure.

import { droppedRows, excludedSet, filteredOutSet } from "./rowstate";
import type { Dataset } from "./types";

/** The row state a row-aligned output inherits: every excluded row, and every row the Data filter drops, stays an
 *  excluded row. The filter itself is NOT copied (its predicates name the source's columns, which the output does
 *  not have), so filtered-out rows become manual exclusions; `note` says so. */
export function carriedRowState(source: Dataset, outputRows: number): { patch: Partial<Dataset>; note: string } {
  const excluded = excludedSet(source), filtered = filteredOutSet(source);
  const rows = [...droppedRows(source)].filter((r) => Number.isInteger(r) && r >= 0 && r < outputRows).sort((a, b) => a - b);
  if (rows.length === 0) return { patch: {}, note: "" };
  const onlyFiltered = rows.filter((r) => !excluded.has(r) && filtered.has(r)).length;
  const note = `${rows.length} excluded row${rows.length === 1 ? "" : "s"} carried to the output${onlyFiltered ? ` (${onlyFiltered} filtered-out as excluded; the Data filter itself is not copied)` : ""}`;
  return { patch: { excludedRows: rows }, note };
}
