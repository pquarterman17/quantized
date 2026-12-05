// `POST /api/export/worksheet` (routes/export_table.py): a worksheet table ->
// CSV / TSV / Excel download. Its own module, imported only by the lazy export
// body (commands/worksheetExport.ts), so it never reaches the eager bundle.

import { postDownload } from "./http";

export type WorksheetExportFormat = "csv" | "tsv" | "xlsx" | "pdf";
export type TableColumnKind = "number" | "text" | "datetime" | "time";

/** One exported column (routes/export_table.py `TableColumn`): numbers, text,
 *  a date column's epoch seconds, or a time of day's seconds since midnight; null for a blank cell. */
export interface TableColumnWire {
  name: string;
  unit: string;
  kind: TableColumnKind;
  /** A date or time column's pattern (lib/columnTime.ts, a closed list): the Excel cell's number format. Absent: the default look. */
  pattern?: string;
  cells: (number | string | null)[];
  /** The Comments cell, line breaks kept; sent only when the user asks for the row. */
  comment?: string;
}

export interface WorksheetExportSheet {
  name: string;
  columns: TableColumnWire[];
  /** Cell notes, written as Excel comments (routes/export_table.py `TableNote`); CSV and TSV drop them. */
  notes?: { row: number; col: number; text: string }[];
  /** Fill, font colour, bold, italic and alignment (io/table_looks.py), written to Excel only; absent without looks. */
  /** Further header rows under the Comments row (routes/export_table.py `TableLabelRow`); absent = the usual header. */
  label_rows?: { name: string; cells: string[] }[];
  looks?: import("../../components/Stage/worksheet/worksheetLooksWire").TableLooksWire;
  /** Cell formulas, sent ONLY on the export dialog's "Formulas instead of values" choice and written as Excel formulas only where Excel computes the same (components/Stage/worksheet/worksheetFormulasWire.ts); without them, and for CSV, TSV and PDF, the values are written. */
  formulas?: { row: number; col: number; text: string }[];
}

export function exportWorksheetTable(
  body: { sheets: WorksheetExportSheet[]; fmt: WorksheetExportFormat; header: boolean; filename: string },
  signal?: AbortSignal,
): Promise<void> {
  return postDownload("/api/export/worksheet", body, `${body.filename}.${body.fmt}`, signal);
}
