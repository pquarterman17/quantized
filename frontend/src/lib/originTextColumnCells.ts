import type { DataStruct } from "./types";

/** Raw Origin text-column entries, in stable short-name order. This small
 * reader stays eager because plot encodings can bind categorical sidecars. */
export function textColumnEntries(ds: Pick<DataStruct, "metadata">): [string, unknown[]][] {
  const metadata = ds.metadata ?? {};
  const raw = metadata["text_columns"] ?? metadata["origin_text_columns"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>)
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
 *  rule of every text group / facet / pair reader (`textGroupColumns`, `textFacetRows`, `groupReader`). */
export function textCellsLineUp(d: Pick<DataStruct, "values" | "metadata">, cells: readonly unknown[]): boolean {
  return cells.length === d.values.length || (cells.length < d.values.length && !("preview_source_rows" in (d.metadata ?? {})));
}

// `originTextColumnNames` live in ./originTextColumnNamesOf.ts: no eager module uses them.
export * from "./originTextColumnNamesOf";
