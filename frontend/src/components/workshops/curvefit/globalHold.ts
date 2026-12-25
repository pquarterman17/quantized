// Curve Fit — Global fit and Compare datasets: the Hold column of their shared parameter table, as the request
// fields it becomes. A held parameter is sent as `fixed` (the field the single fit uses; the route holds it at its
// start in every series, a shared one in all of them). Its value is the Start typed beside it, else the model's
// default (the single fit's rule). A hold needs a `p0` to carry that value, so the OTHER blank starts go as null,
// which the route reads as "automatic for this parameter": holding one value must not turn every other start into
// the registry default. With nothing held, the request is exactly what it was before this column existed.
//
// A free parameter with min = max is refused before the run, with the words the route uses for the same row
// (calc.fit_holds.check_collapsed_bounds): the bounded solver divides by the width, so the fit used to end in a
// non-finite residual (Compare datasets) or an unexplained "did not converge" (Fit globally).

import type { FitParamRow, ParsedFitParams } from "../../../lib/fitParams";
import { holdsChosen } from "../../../lib/fitHolds";
import { collapsedRowError, readParamNumber } from "../../../lib/paramRowCheck";

export interface HoldWire {
  p0?: (number | null)[];
  fixed?: boolean[];
}

/** `p0` / `fixed` for the one-model request. `edited[i]`: the user typed row i's start. */
export function holdWire(rows: readonly FitParamRow[], parsed: ParsedFitParams, edited: readonly boolean[], modelHold?: readonly boolean[]): HoldWire {
  if (!holdsChosen(parsed.fixed, modelHold)) return edited.some(Boolean) ? { p0: parsed.p0 } : {};
  return { p0: parsed.p0.map((v, i) => (rows[i]?.fixed || edited[i] ? v : null)), fixed: parsed.fixed };
}

/** The refusal for a free parameter whose min equals its max, else null. */
export function collapsedRangeRefusal(rows: readonly FitParamRow[]): string | null {
  for (const r of rows) {
    const lo = readParamNumber(r.min);
    const hi = readParamNumber(r.max);
    if (r.fixed || typeof lo !== "number" || lo !== hi) continue;
    return collapsedRowError(r.name, lo);
  }
  return null;
}
