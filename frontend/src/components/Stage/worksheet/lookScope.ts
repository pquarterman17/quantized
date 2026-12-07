// What a look click acts on (the toolbar's Look button and the cell menu): the cell range when the cursor has one,
// else the selected rows and columns. A block that spans every row of its columns is a COLUMN look and one that spans
// every column of its rows is a ROW look, so colouring a column is one record, not one per cell (lib/cellLooks.ts).

import type { LookTarget } from "../../../lib/cellLooks";
import { type CellRange, rangeCols, rangeRows } from "../../../lib/gridCursor";

export interface LookSelection {
  range: CellRange | null;
  /** Display order of the source rows. */
  order: readonly number[];
  hidden: ReadonlySet<number>;
  selectedRows: ReadonlySet<number>;
  selectedCols: ReadonlySet<number>;
  /** Rows of the sheet and its value columns (the X column is one more). */
  rowCount: number;
  colCount: number;
}

/** The selection the grid hands the Look entries (`view`: the worksheet view; `range`: the cell cursor's block). */
export function lookSelectionOf(
  view: { order: readonly number[]; selected: ReadonlySet<number>; selectedCols: ReadonlySet<number>; data: { time: readonly unknown[]; labels: readonly unknown[] } },
  range: CellRange | null,
  hidden: ReadonlySet<number>,
): LookSelection {
  return { range, order: view.order, hidden, selectedRows: view.selected, selectedCols: view.selectedCols, rowCount: view.data.time.length, colCount: view.data.labels.length };
}

export function lookTargetOf(s: LookSelection): LookTarget | null {
  let rows: number[];
  let cols: number[];
  if (s.range) {
    rows = rangeRows(s.range, s.order);
    cols = rangeCols(s.range, s.hidden);
  } else if (s.selectedRows.size || s.selectedCols.size) {
    rows = s.selectedRows.size ? [...s.selectedRows] : [];
    cols = s.selectedCols.size ? [...s.selectedCols] : [];
  } else return null;
  const allRows = rows.length === 0 || rows.length >= s.rowCount;
  const allCols = cols.length === 0 || cols.length >= s.colCount + 1;
  if (allRows && cols.length) return { kind: "cols", cols };
  if (allCols && rows.length) return { kind: "rows", rows };
  return rows.length && cols.length ? { kind: "cells", cols, rows } : null;
}
