// The "Spline" line connect (gap audit 3, N6): a natural cubic spline through the points. The maths and
// the sampling now live in `connectCurve.ts` beside the other connect kinds (monotone, B-spline,
// segments); this module keeps the spline-named entry points the canvas, the Inspector notice and the
// tests use. See `connectCurve.ts` for the rules: strictly monotonic X, at most `SPLINE_MAX_ROWS` rows,
// a refused curve is drawn straight in row order (never resorted).

import { connectDense, connectDenseCached, functionRefusal, SUBSTEPS, type Dense } from "./connectCurve";
import type { DataStruct } from "./types";

export { SUBSTEPS };
export type { Dense };

type Cell = number | null | undefined;

/** Why a spline cannot be drawn for these rows, or null when it can. */
export const splineRefusal = functionRefusal;

export const splineEligible = (xs: readonly Cell[], ys: readonly Cell[]): boolean => splineRefusal(xs, ys) === null;

/** The spline-connected curve, or null when it cannot be drawn (see `splineRefusal`). */
export const splineDense = (xs: readonly Cell[], ys: readonly Cell[]): Dense | null => connectDense("spline", xs, ys);

/** `splineDense`, remembered per data identity. */
export const splineDenseCached = (xs: readonly Cell[], ys: readonly Cell[]): Dense | null => connectDenseCached("spline", xs, ys);

/** Why `channel`'s spline connect would be drawn straight against `xKey`, or null (the Inspector notice). */
export function channelSplineRefusal(ds: DataStruct, xKey: number | null, channel: number) {
  const xs = xKey == null ? ds.time : ds.values.map((r) => r[xKey]);
  return splineRefusal(xs, ds.values.map((r) => r[channel]));
}
