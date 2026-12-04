// The text of a point label of one curve (wave 53): the Y value, X, "(x, y)", the row number or a column, in the number format of the record.
// ONE formatter with the value on a bar (`lib/barValues.formatValue`). Lazy with the layout.

import { formatValue } from "./barValues";
import type { CurveLabels } from "./curveLabels";
import { categoricalLevels } from "./categorical";
import { labelTexter, cutLabel } from "./pointLabelText";
import type { DataStruct } from "./types";

const plain = (v: number): string => String(Number(v.toPrecision(6)));

/** The label text of each dataset row for curve `ch` (null where there is none: a blank cell, a value that is not a number). */
export function curveTexter(data: DataStruct, spec: CurveLabels, ch: number, xAt: (row: number) => number): (row: number) => string | null {
  const num = (v: number): string => (spec.fmt === "fixed" || spec.fmt === "sci" ? formatValue(v, spec.fmt, spec.digits) : plain(v));
  const what = spec.what ?? "column";
  if (what === "row") return (r) => String(r + 1); // the worksheet's row number
  if (what === "column") {
    const numeric = spec.text === undefined && spec.key !== undefined && !categoricalLevels(data, spec.key);
    if (!numeric || !(spec.fmt === "fixed" || spec.fmt === "sci")) return labelTexter(data, spec.key ?? -1, spec.text);
    const key = spec.key as number;
    return (r) => {
      const v = data.values[r]?.[key];
      return v === undefined || !Number.isFinite(v) ? null : cutLabel(num(v));
    };
  }
  return (r) => {
    const x = xAt(r), y = data.values[r]?.[ch];
    if (what === "x") return Number.isFinite(x) ? cutLabel(num(x)) : null;
    if (y === undefined || !Number.isFinite(y)) return null;
    return what === "y" ? cutLabel(num(y)) : Number.isFinite(x) ? cutLabel(`(${num(x)}, ${num(y)})`) : null;
  };
}
