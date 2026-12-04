// The label rows (lib/labelRowsView.ts) of a sheet as the export writes them: the header rows under Long Name, in the sheet's
// own order, plus whether its Units and Comments rows are among the shown ones. Only a sheet whose rows were chosen has an
// entry; every other sheet exports exactly as before. The Long Name row is always written (it names the columns).

import { shownLabelRows } from "../../../lib/labelRowsView";
import type { Dataset } from "../../../lib/types";
import { worksheetTableColumns } from "./worksheetTable";

export interface LabelRowsWire {
  units: boolean;
  comments: boolean;
  rows: { name: string; cells: string[] }[];
}

/** `null` when the sheet shows the default rows. `skipDisregard` must match the table's own columns, so the cells line up. */
export function worksheetLabelRowsWire(ds: Dataset, skipDisregard: boolean): LabelRowsWire | null {
  if (!ds.labelRows) return null;
  const shown = shownLabelRows(ds).rows;
  const cols = worksheetTableColumns(ds, skipDisregard);
  const extra = shown.filter((r) => r.placement === "line" && r.key !== "comments" && !r.drawn);
  return {
    units: shown.some((r) => r.key === "units"),
    comments: shown.some((r) => r.key === "comments"),
    rows: extra.map((r) => ({ name: r.name, cells: cols.map((c) => (c.channel !== undefined && c.channel >= 0 ? r.text(c.channel) : "")) })),
  };
}
