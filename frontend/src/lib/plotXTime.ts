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

type Cols = Record<number, ColumnProps> | undefined;
type Flags = { is: true | "date" | "clock"; pattern?: string } | null;

/** What column `col` is as an axis: `is` as `xIsDate` says (`true` dates with a time of day, "date" all midnight, "clock"), and
 *  the column's own display pattern (a closed list) when the user chose one; a column with none keeps the automatic look. */
function flagsOf(ds: DataStruct, props: Cols, col: number, values: Iterable<number | null | undefined>): Flags {
  const kind = timeKindAt(ds, props, col);
  const f = props?.[col]?.format;
  const pattern = f && kind && f.kind === kind && isKnownPattern(kind, f.pattern) ? f.pattern : undefined;
  const is = kind === "date" ? (isDateOnly(values) ? "date" : true) : kind === "time" ? "clock" : null;
  return is ? { is, pattern } : null;
}

export function xTimeFlags(ds: DataStruct, xKey: number | null, columnProps?: Cols): Pick<PlotPayload, "xIsDate" | "xTimePattern"> {
  const f = flagsOf(ds, columnProps, xKey ?? -1, xKey == null ? ds.time : ds.values.map((row) => row[xKey]));
  return f ? { xIsDate: f.is, xTimePattern: f.pattern } : {};
}

/** The left Y axis is a date (or time-of-day) axis when every curve on it (`yKeys` not in `y2Keys`) is a column of the same
 *  kind: a date with a clock, or with numbers, stays numeric (`setYKeys` refuses to make one). */
export function yTimeFlags(ds: DataStruct, yKeys: readonly number[] | null | undefined, y2Keys: readonly number[] | null | undefined, columnProps?: Cols): Pick<PlotPayload, "yIsDate" | "yTimePattern"> {
  const own = (yKeys ?? []).filter((c) => !y2Keys?.includes(c)).map((c) => flagsOf(ds, columnProps, c, ds.values.map((row) => row[c])));
  const f = own[0];
  if (!f || own.some((o) => !o || (o.is === "clock") !== (f.is === "clock"))) return {};
  // One kind is enough; the date-only look and a pattern need every curve to agree (`yTimeSpec` and the server say the same).
  return { yIsDate: own.every((o) => o?.is === f.is) ? f.is : true, yTimePattern: own.every((o) => o?.pattern === f.pattern) ? f.pattern : undefined };
}
