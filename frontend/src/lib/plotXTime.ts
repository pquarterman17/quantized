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
function flagsOf(ds: DataStruct, props: Cols, col: number, values: () => Iterable<number | null | undefined>): Flags {
  const kind = timeKindAt(ds, props, col);
  const f = props?.[col]?.format;
  const pattern = f && kind && f.kind === kind && isKnownPattern(kind, f.pattern) ? f.pattern : undefined;
  const is = kind === "date" ? (isDateOnly(values()) ? "date" : true) : kind === "time" ? "clock" : null;
  return is ? { is, pattern } : null;
}

export function xTimeFlags(ds: DataStruct, xKey: number | null, columnProps?: Cols): Pick<PlotPayload, "xIsDate" | "xTimePattern"> {
  const f = flagsOf(ds, columnProps, xKey ?? -1, () => (xKey == null ? ds.time : ds.values.map((row) => row[xKey])));
  return f ? { xIsDate: f.is, xTimePattern: f.pattern } : {};
}

/** What the curves on one Y axis are, as that axis draws them: all one kind (`yAxisTime`). */
export type AxisTime = { is: true | "date" | "clock"; pattern?: string };

/** An axis is a date (or time-of-day) axis when every curve on it (`keys`) is a column of the same kind: a date with a clock,
 *  or with numbers, stays numeric (`setYKeys` refuses to make one). One kind is enough; the date-only look and a pattern need
 *  every curve to agree (`yTimeSpec` and the server say the same). The ONE rule for Y1, Y2 and Y3+. */
export function yAxisTime(ds: DataStruct, keys: readonly number[], columnProps?: Cols): AxisTime | null {
  const own = keys.map((c) => flagsOf(ds, columnProps, c, () => ds.values.map((row) => row[c])));
  const f = own[0];
  if (!f || own.some((o) => !o || (o.is === "clock") !== (f.is === "clock"))) return null;
  return { is: own.every((o) => o?.is === f.is) ? f.is : true, pattern: own.every((o) => o?.pattern === f.pattern) ? f.pattern : undefined };
}

/** The date flags of every Y axis: Y1 as `yIsDate` / `yTimePattern`, Y2 and Y3+ (`n` = 2, 3 ...) in `yTimes`. `axisOf(ch)` is the
 *  axis number a plotted channel rides (1 = Y1). Nothing is set for an axis that is not one. */
export function yAxisTimes(ds: DataStruct, plotted: readonly number[], axisOf: (ch: number) => number, columnProps?: Cols): Pick<PlotPayload, "yIsDate" | "yTimePattern" | "yTimes"> {
  const out: Pick<PlotPayload, "yIsDate" | "yTimePattern" | "yTimes"> = {};
  for (const n of new Set(plotted.map(axisOf))) {
    const t = yAxisTime(ds, plotted.filter((c) => axisOf(c) === n), columnProps);
    if (!t) continue;
    if (n === 1) Object.assign(out, { yIsDate: t.is, yTimePattern: t.pattern });
    else (out.yTimes ??= {})[n] = t;
  }
  return out;
}

/** The left Y axis (`yKeys` not in `y2Keys`) and Y2 (`y2Keys`); Y3+ come with the axes (`lib/multiY.ts`). */
export function yTimeFlags(ds: DataStruct, yKeys: readonly number[] | null | undefined, y2Keys: readonly number[] | null | undefined, columnProps?: Cols): Pick<PlotPayload, "yIsDate" | "yTimePattern" | "yTimes"> {
  return yAxisTimes(ds, yKeys ?? [], (c) => (y2Keys?.includes(c) ? 2 : 1), columnProps);
}
