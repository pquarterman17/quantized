// Tabulate's own subset range (docs/analysis_range_contract.md): worksheet rows only (no X role), read from the
// tool's own selection slot, never from another window's. Tabulate reads rows itself (it also summarizes a sampled
// preview of a lazy book), so it narrows through lib/rangedView rather than the resolver; the offered "selected
// rows" narrow the same way once the user takes them.

import { useMemo } from "react";

import { sliceDataStruct } from "../../../lib/datasetsplit";
import { measuredRangedView } from "../../../lib/measuredCut";
import type { RangedView } from "../../../lib/rangedView";
import type { RowRange } from "../../../lib/rowRange";
import type { Dataset } from "../../../lib/types";
import { selectionItemForTool } from "../../../store/analysisSelection";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";

export const TABULATE_TOOL = "tabulate";

/** The analysis view of `dataset` inside the row range, then only the picked source rows (null = every row). A range
 *  that cannot apply gives no data, never every row (lib/rangedView). */
export function tabulateView(dataset: Dataset | null | undefined, range: RowRange | null, picked: readonly number[] | null): RangedView {
  const ranged = measuredRangedView(dataset, range); // a SIMS element's filled cells are blank, not values
  if (!picked || !ranged.data || !dataset) return ranged;
  const rows = ranged.rowIds ?? Array.from({ length: dataset.data.time.length }, (_v, i) => i);
  const wanted = new Set(picked);
  const at = rows.flatMap((row, index) => (wanted.has(row) ? [index] : []));
  return { data: sliceDataStruct(ranged.data, at), rowIds: at.map((index) => rows[index]!), refusal: null };
}

/** The range and picked rows Tabulate holds on worksheet `datasetId` right now (read afresh, for an async path). */
export function tabulateSubsetOf(datasetId: string): { range: RowRange | null; picked: readonly number[] | null } {
  const item = selectionItemForTool(TABULATE_TOOL, datasetId);
  return { range: item?.rowRange ?? null, picked: item?.rowIds ?? null };
}

/** Tabulate's rows for the active worksheet: its own slot's range and selected rows, the view they leave. */
export function useTabulateView(active: Dataset | null, grouped: Dataset | null): RangedView {
  const slot = useToolAnalysisSelection(TABULATE_TOOL);
  const item = slot?.items.find((entry) => entry.datasetId === active?.id) ?? null;
  const range = item?.rowRange ?? null;
  const picked = item?.rowIds ?? null;
  return useMemo(() => tabulateView(grouped, range, picked), [grouped, range, picked]);
}
