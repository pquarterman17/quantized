// The row menu's Hide rows / Show all rows / Freeze rows entries (W27, W31), beside the column menu's Hide / Freeze
// columns. View only: hidden rows stay in the data, every plot, fit, statistic and export, and the row numbers
// (always source rows) show where rows are missing. Pure builder over the store actions.

import { MAX_FROZEN_ROWS } from "../../../lib/cellMask";
import { hideRows, setFrozenRows, showRows } from "../../../store/worksheetRowView";
import type { Dataset } from "../../../lib/types";
import type { ContextMenuItem } from "../../overlays/ContextMenu";
import type { WorksheetView } from "./useWorksheetView";

/** `row` is the right-clicked source row; the selected rows are the target when it is one of them. */
export function rowViewItems(ds: Dataset, view: Pick<WorksheetView, "selected" | "order" | "hiddenRows" | "frozenRows">, row: number): ContextMenuItem[] {
  const targets = view.selected.has(row) ? [...view.selected].sort((a, b) => a - b) : [row];
  const hidden = view.hiddenRows.size;
  const through = view.order.indexOf(row) + 1; // display rows from the top down to this one
  const noFreeze = through === 0 ? "this row is not shown" : through > MAX_FROZEN_ROWS ? `at most ${MAX_FROZEN_ROWS} rows can be frozen` : undefined;
  return [
    { separator: true },
    {
      label: targets.length > 1 ? `Hide ${targets.length} rows` : "Hide row",
      title: "View only: the rows stay in the data, plots, fits, statistics and exports; the row numbers show the gap",
      run: () => hideRows(ds.id, targets),
    },
    {
      label: hidden ? `Show all rows (${hidden} hidden)` : "Show all rows",
      disabled: hidden === 0,
      title: hidden === 0 ? "no rows are hidden" : undefined,
      run: () => showRows(ds.id),
    },
    {
      label: `Freeze through row ${row + 1}`,
      disabled: noFreeze !== undefined,
      title: noFreeze ?? "Keep the rows down to this one in view while scrolling down",
      run: () => setFrozenRows(ds.id, through),
    },
    {
      label: view.frozenRows ? `Unfreeze rows (first ${view.frozenRows})` : "Unfreeze rows",
      disabled: view.frozenRows === 0,
      title: view.frozenRows === 0 ? "no rows are frozen" : undefined,
      run: () => setFrozenRows(ds.id, 0),
    },
  ];
}
