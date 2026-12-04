// A worksheet's row layout (W27 hidden rows, W31 frozen rows): the display order without the hidden rows, and the
// two saved facts the grid and the row menu read. Its own file because useWorksheetView.ts is over its size budget.

import { useMemo } from "react";

import type { Dataset } from "../../../lib/types";
import { hiddenRowSet, withoutHiddenRows } from "../../../lib/cellMask";

export interface RowView {
  /** `sorted` (the filtered, sorted display rows) minus the hidden rows. */
  order: number[];
  /** Hidden source rows (view only). */
  hiddenRows: ReadonlySet<number>;
  /** Display rows frozen at the top. */
  frozenRows: number;
}

/** What a grid without a row view (a test, a preview) gets. */
export const NO_ROW_VIEW = { hiddenRows: new Set<number>(), frozenRows: 0 } as const;

export function useRowView(ds: Dataset, sorted: number[]): RowView {
  const hiddenRows = useMemo(() => hiddenRowSet(ds.data.metadata), [ds.data.metadata]);
  const order = useMemo(() => withoutHiddenRows(sorted, hiddenRows), [sorted, hiddenRows]);
  return { order, hiddenRows, frozenRows: ds.frozenRows ?? 0 };
}
