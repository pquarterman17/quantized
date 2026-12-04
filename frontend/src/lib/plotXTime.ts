// Which kind of X a plot draws: the payload's `xIsDate` (lib/plotdata.ts). The plotted X (`xKey`, null = the sheet's own X)
// is a date column (`true`: dates with a time of day, `"date"`: every value midnight) or a time of day (`"clock"`). Read like
// the one column reader (lib/columnKind.ts) does, kept this small because the plot loads it first: the importers' flags, then
// the user's Format choice when the caller passes the dataset's `columnProps`. A column picked as X later, or the X of a
// second data set, is read the same way.

import { flagKind, isKnownPattern } from "./columnTimeKinds";
import type { ColumnProps } from "./columnProps";
import { isDateOnly } from "./dateOnly";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

/** `"date"` or `"time"` when column `col` (-1 = X) of `data` holds one, else null: the importers' flag (`flagKind`), then the user's format. */
export function timeKindAt(data: Pick<DataStruct, "metadata" | "labels">, props: Record<number, ColumnProps> | undefined, col: number): "date" | "time" | null {
  const k = flagKind(data.metadata, data.labels, col) ?? props?.[col]?.format?.kind;
  return k === "date" || k === "time" ? k : null;
}

export function xTimeFlags(ds: DataStruct, xKey: number | null, columnProps?: Record<number, ColumnProps>): Pick<PlotPayload, "xIsDate" | "xTimePattern"> {
  const kind = timeKindAt(ds, columnProps, xKey ?? -1);
  const d = kind === "date" ? (isDateOnly(xKey == null ? ds.time : ds.values.map((row) => row[xKey])) ? "date" : true) : kind === "time" && "clock";
  // The column's own display pattern (a closed list) decides its tick labels; a column with none keeps the automatic look.
  const f = columnProps?.[xKey ?? -1]?.format;
  const pattern = f && kind && f.kind === kind && isKnownPattern(kind, f.pattern) ? f.pattern : undefined;
  return d ? { xIsDate: d, ...(pattern ? { xTimePattern: pattern } : {}) } : {};
}
