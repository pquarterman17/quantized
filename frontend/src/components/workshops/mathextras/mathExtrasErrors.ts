// What a Math extras output does with its source's bound error columns: the
// interpolated or resampled curve has no pointwise error that can be computed
// from the source's, so none is written and the status line says so.

import { errorsNotCarriedNote } from "../../../lib/derivedErrorCarry";
import type { Dataset } from "../../../lib/types";

const WHY: Record<string, string> = {
  scatter: "an interpolated value has no pointwise error of its own",
  trace: "a curve resampled by arc length has no pointwise error of its own",
  bspline: "a fitted or interpolating spline has no pointwise error of its own",
};

/** "; error column not carried (...): why", or "" (no source error, or a mode that makes no curve). */
export function errorNote(source: Dataset | undefined, mode: string): string {
  const why = WHY[mode];
  const note = source && why ? errorsNotCarriedNote(source, why) : "";
  return note ? `; ${note}` : "";
}
