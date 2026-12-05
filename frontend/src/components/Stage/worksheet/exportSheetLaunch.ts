// The worksheet's Export button: the dialog and its writers load when it is pressed.

import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

/** "⇩ Export…": this sheet, or its selected rows in view order (lazy body). */
export function exportSheet(ds: Dataset, rows: number[]): void {
  void runLazy("Loading export…", () => import("../../../commands/worksheetExport"))
    // A still-pending book shows preview rows, which name no real row: export it all.
    .then((m) => m.runExportWorksheet(useApp.getState, { ids: [ds.id], rows: ds.pending ? [] : rows }), onLoadFailure);
}
