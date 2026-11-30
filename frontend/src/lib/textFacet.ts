// A facet (Plot > Facet by column...) by a CSV TEXT column. A facet is saved as a number (`facetKey`), but a
// text column lives in `metadata.text_columns`, not among the channels, so it has no channel number. Its key is
// TEXT_FACET_BASE + its position in `textColumnEntries` (the sidecar order, stable when real columns are added
// or removed), which no real channel number can reach. An older build reads such a key as a column that does
// not exist and draws a plain plot, never a facet by another column.
//
// Kept free of `lib/groupableColumns` on purpose (this module is eager, that one is not): the cells are coded
// by the same rule (trimmed text, blank or "nan" = no level, levels in order of first appearance) (the sheet's groupable
// text columns), pinned against pandas groupby in `Stage/MultiPanelStage.textFacet.test.tsx`.

import { textCellsLineUp, textColumnEntries } from "./originTextColumnCells";
import type { DataStruct } from "./types";

export const TEXT_FACET_BASE = 1_000_000;

/** Each row's level of the text facet `key` (null: the row has no level), or no rows at all when the sheet has
 *  no such text column (fail closed: no panels, never another column's). */
export function textFacetRows(d: DataStruct, key: number): (string | null)[] {
  const cells = textColumnEntries(d)[key - TEXT_FACET_BASE]?.[1];
  if (!cells || !textCellsLineUp(d, cells)) return [];
  return d.values.map((_, i) => {
    const t = String(cells[i] ?? "").trim(); // past the column's end: no level
    return /^(nan)?$/i.test(t) ? null : t;
  });
}
