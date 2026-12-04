// What a matrix build reads from a worksheet dataset (lib/matrixBuild.ts's `BlockSource`). Pure.

import { columnMetaList } from "./columnmeta";
import type { BlockSource, LabelField } from "./matrixBuild";
import type { Dataset } from "./types";

/** The cells, headers and column names of `ds`: a missing or non-finite cell is NaN, a categorical column is text. */
export function blockSourceOf(ds: Dataset): BlockSource {
  const d = ds.data;
  const comments = columnMetaList(d);
  return {
    rowCount: d.time.length,
    cell: (row, col) => {
      const v = col < 0 ? d.time[row] : d.values[row]?.[col];
      return typeof v === "number" && Number.isFinite(v) ? v : NaN;
    },
    header: (col, field: LabelField) => (col < 0 ? "" : field === "name" ? (d.labels[col] ?? "") : field === "units" ? (d.units[col] ?? "") : (comments[col]?.comment ?? "")),
    colName: (col) => (col < 0 ? String(d.metadata["x_column_name"] ?? "X") : (d.labels[col] ?? `column ${col + 1}`)),
    isText: (col) => col >= 0 && d.cat_levels?.[col] !== undefined,
  };
}
