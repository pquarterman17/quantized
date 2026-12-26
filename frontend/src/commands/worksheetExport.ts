// "Export worksheet…" (the worksheet toolbar, its menus and the old command id):
// the Export data dialog opened on the worksheet (commands/exportData.ts).

import type { StoreGet } from "../lib/exportActive";
import { runExportData } from "./exportData";
import type { WorksheetExportScope } from "./worksheetExportPrepare";

export type { WorksheetExportScope };

export const runExportWorksheet = (s: StoreGet, scope: WorksheetExportScope = {}): Promise<void> => runExportData(s, "export-worksheet", scope);
