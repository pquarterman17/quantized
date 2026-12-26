// The lazy-only half of originTextColumnCells.ts (bundle diet, plans/BUNDLE_HEADROOM.md slice 34):
// the text-column name lister. Only lazy modules and tests call it.
// The code moved here verbatim and originTextColumnCells.ts re-exports it with `export *` -
// importers and tests are unchanged, and Rollup bundles this file with the
// lazy chunks that use it. architecture.test.ts ("re-exported lazy half")
// keeps eager modules off it.

import { textCellsLineUp, textColumnEntries } from "./originTextColumnCells";
import type { DataStruct } from "./types";

export function originTextColumnNames(ds: Pick<DataStruct, "metadata">): string[] {
  return textColumnEntries(ds).map(([shortName]) => shortName);
}

// `textColumnOffered`: only the group / facet pickers ask (bundle diet).

/** Is this text cell blank? Whitespace, a missing cell and the string "nan" are (`textGroupColumns` reads them as no category). */
const blankCell = (c: unknown): boolean => {
  const t = c == null ? "" : String(c).trim().toLowerCase();
  return t === "" || t === "nan";
};

/** Is this text column OFFERED in the group, facet and sig-mark pickers (`textGroupColumns`)? It must line up, and a
 *  SHORT one must be mostly filled: at least two non-blank cells (one level is no grouping) and at least half the
 *  rows, so a note in one cell of a long sheet is not offered everywhere. A column as long as the rows is always
 *  offered, as before. Only the offer narrows: a reader still accepts a short column chosen before (polish32). */
export function textColumnOffered(d: Pick<DataStruct, "values" | "metadata">, cells: readonly unknown[]): boolean {
  if (!textCellsLineUp(d, cells)) return false;
  const rows = d.values.length;
  if (cells.length === rows) return true;
  const filled = cells.reduce<number>((n, c) => n + (blankCell(c) ? 0 : 1), 0);
  return filled >= 2 && filled * 2 >= rows;
}
