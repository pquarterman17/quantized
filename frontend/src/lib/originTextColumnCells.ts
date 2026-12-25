import { isRecord } from "./rowSidecars";
import type { DataStruct } from "./types";

/** Raw Origin text-column entries, in stable short-name order. This small
 * reader stays eager because plot encodings can bind categorical sidecars. */
export function textColumnEntries(ds: Pick<DataStruct, "metadata">): [string, unknown[]][] {
  const metadata = ds.metadata ?? {};
  const raw = metadata["text_columns"] ?? metadata["origin_text_columns"];
  if (!isRecord(raw)) return [];
  return Object.entries(raw)
    .filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
    .sort(([a], [b]) => a.length - b.length || a.localeCompare(b));
}

export function textColumnCells(ds: Pick<DataStruct, "metadata">, name: string): readonly unknown[] | null {
  return textColumnEntries(ds).find(([n]) => n === name)?.[1] ?? null;
}

/** Do `cells` (one text column) stand row for row against `d`? A column may END before the sheet does: an Origin
 *  column of 5 cells on a 6-row sheet, or one whose blank tail a row edit trimmed (`sliceRowSidecars`); the rows past
 *  its end are blank, as the worksheet shows them. It may never be LONGER than the rows. A sampled preview numbers its
 *  rows differently from the source (`preview_source_rows`), so there the column must still match exactly. The ONE
 *  alignment rule of every text group / facet / pair READER (`textFacetRows`, `groupReader`): a column chosen before
 *  keeps reading, its blank rows a missing category. */
export function textCellsLineUp(d: Pick<DataStruct, "values" | "metadata">, cells: readonly unknown[]): boolean {
  const rows = d.values.length;
  if (cells.length === rows) return true;
  return cells.length < rows && !("preview_source_rows" in (d.metadata ?? {}));
}

// `originTextColumnNames` live in ./originTextColumnNamesOf.ts: no eager module uses them.
export * from "./originTextColumnNamesOf";
