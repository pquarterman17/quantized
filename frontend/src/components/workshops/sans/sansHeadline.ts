// Small-angle scattering window: the one-line result, to the precision the error supports (pure).

import { fmtNum } from "../../../lib/format";
import type { QUnit } from "./sansInput";
import { fmtPm } from "./sansTable";
import type { SansRun } from "./useSans";

export function sansHeadline(run: SansRun, _unit: QUnit, length: string): string {
  if (run.mode === "guinier") {
    const r = run.res;
    return `${r.size_name} = ${fmtPm(r.size, r.size_err)} ${length}, ${r.intercept_name} = ${fmtPm(r.i0, r.i0_err)}`;
  }
  if (run.mode === "power") {
    const r = run.res;
    const n = r.exponent_fixed ? fmtNum(r.exponent) : fmtPm(r.exponent, r.exponent_err);
    return `n = ${n}, P = ${fmtPm(r.constant, r.constant_err)}, B = ${fmtPm(r.background, r.background_fitted ? r.background_err : null)}`;
  }
  return `${run.res.name} plot, ${run.res.x.length} points`;
}
