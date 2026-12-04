// Which kind of X a plot draws: the payload's `xIsDate` (lib/plotdata.ts). The plotted X (`xKey`, null = the sheet's own X)
// is a date column (`true`: dates with a time of day, `"date"`: every value midnight) or a time of day (`"clock"`). Read through
// the one column reader (lib/columnKind.ts): the importers' flags first, then the user's Format choice when the caller
// passes the dataset's `columnProps`. A column picked as X later, or the X of a second data set, is read the same way.

import { columnTimeKind } from "./columnKind";
import type { ColumnProps } from "./columnProps";
import { isDateOnly } from "./dateOnly";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

export function xTimeFlags(ds: DataStruct, xKey: number | null, columnProps?: Record<number, ColumnProps>): Pick<PlotPayload, "xIsDate"> {
  const kind = columnTimeKind({ data: ds, columnProps }, xKey ?? -1)?.kind;
  const d = kind === "date" ? (isDateOnly(xKey == null ? ds.time : ds.values.map((row) => row[xKey])) ? "date" : true) : kind === "time" && "clock";
  return d ? { xIsDate: d } : {};
}
