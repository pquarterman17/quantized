// "Row number" as a plot's X (audit row C63). A sheet gets an ordinary computed column named "Row number" whose formula is `row()`
// (1-based, the number the worksheet's row header shows); the plot's X is then that column, so every reader of an X (the axis title,
// the export, fits, the cursor, statistics of a range, Select points, an inset, a stacked or facet plot, a page panel, a saved figure,
// Copy format) reads a real column and nothing needs a special case. A curve with its own rows keeps the true row number (the column
// holds every row's), insert and delete renumber it with the sheet, and v0.46.0 evaluates `row()` too, so it draws the same X.

import type { Dataset } from "./types";

export const ROW_NUMBER_LABEL = "Row number";
export const ROW_NUMBER_EXPR = "row()";

/** The channel of `ds`'s row-number column (a computed column whose formula is `row()`), or null when it has none. */
export function rowNumberChannel(ds: Pick<Dataset, "data" | "formulas"> | null | undefined): number | null {
  const formulas = ds?.formulas ?? [];
  const at = formulas.findIndex((f) => f.expr.replace(/\s+/g, "") === ROW_NUMBER_EXPR);
  return !ds || at < 0 ? null : ds.data.labels.length - formulas.length + at;
}
