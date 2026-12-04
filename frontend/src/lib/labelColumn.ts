// Tick labels from a column (item 54, P29): an axis whose format names a column (`AxisFormat.labelFrom`, the column's NAME, so a column
// that moved or was inserted before it does not matter) puts a tick at each row's value of the axis, with that row's text from the
// column as its label. The result is the typed-ticks form (`custom`, lib/axisFormat.ts), so the canvas and the export draw it with the
// code they already have. A tick position appears once (the first row wins); more than MAX_CUSTOM_TICKS rows are thinned to every k-th.
// Typed tick positions win over the column. A name the sheet no longer has leaves the format as it is: automatic ticks.

import { MAX_CUSTOM_TICKS } from "./axisFormat";
import { levelLabel } from "./categorical";
import type { AxisFormat, DataStruct } from "./types";

/** `fmt` with the ticks its label column gives. `col` is the column whose values the axis shows (-1 = the sheet's X). */
export function withLabelColumn(fmt: AxisFormat, data: DataStruct | undefined, col: number | undefined): AxisFormat {
  const c = fmt.labelFrom && data && !fmt.custom ? data.labels.indexOf(fmt.labelFrom) : -1;
  if (c < 0 || !data || col === undefined) return fmt;
  const seen = new Set<number>(), at: number[] = [], labels: string[] = [];
  data.values.forEach((row, r) => {
    const p = col < 0 ? data.time[r] : row[col], v = row[c];
    if (!Number.isFinite(p) || !Number.isFinite(v) || seen.has(p)) return;
    seen.add(p);
    at.push(p);
    labels.push(levelLabel(data, c, v) ?? String(v));
  });
  const k = Math.max(1, Math.ceil(at.length / MAX_CUSTOM_TICKS));
  return at.length ? { ...fmt, custom: { at: at.filter((_, i) => i % k === 0), labels: labels.filter((_, i) => i % k === 0) } } : fmt;
}

/** Does `fmt` name a label column the sheet does not have (the status line says so)? */
export const labelColumnGone = (fmt: AxisFormat, data: DataStruct | undefined): boolean => !!fmt.labelFrom && !!data && !fmt.custom && !data.labels.includes(fmt.labelFrom);

/** The format the canvas draws for axis `idx` (0 = X, 1 = the left Y): its label column's ticks; a column that is gone is said once in the
 *  status line and the ticks stay automatic. (Loaded with the axis extras; the export resolves the same way in lib/figureSpec.ts.) */
export function labelFmt(fmt: AxisFormat, src: { data: DataStruct; x: number; y?: number }, idx: number): AxisFormat {
  if (labelColumnGone(fmt, src.data)) void import("../store/useApp").then((m) => m.useApp.getState().setStatus("Tick labels from a column: that column is gone, so the ticks are automatic.")).catch(() => undefined);
  return withLabelColumn(fmt, src.data, idx ? src.y : src.x);
}
