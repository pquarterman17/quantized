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
    return `${r.describes_data === false ? "No usable fit. " : ""}n = ${n}, P = ${fmtPm(r.constant, r.constant_err)}, B = ${fmtPm(r.background, r.background_fitted ? r.background_err : null)}`;
  }
  if (run.mode === "model") {
    const r = run.res;
    const k = r.param_names.findIndex((n, j) => /radius/i.test(n) && !r.fixed[j]);
    const j = k >= 0 ? k : r.fixed.findIndex((f) => !f);
    const nm = (r.param_names[j] ?? "").replace(/\s*\(.*\)\s*$/, "");
    const unit = /\(([^)]*)\)\s*$/.exec(r.param_names[j] ?? "")?.[1] ?? "";
    return `${r.describes_data === false ? "No usable fit. " : ""}${nm} = ${fmtPm(r.params[j], r.errors[j])} ${unit}, reduced chi-squared ${r.chi2_red === null ? "—" : fmtNum(r.chi2_red)}`;
  }
  return `${run.res.name} plot, ${run.res.x.length} points`;
}

/** What smearing the result used, in one plain sentence (power law and model fits). */
export function smearingLine(smearing: "none" | "pinhole" | "slit", slit: number | null, qUnit: string, dqOverQ: [number, number] | null): string {
  if (smearing === "pinhole") {
    const span = dqOverQ ? ` (dQ/Q from ${pct(dqOverQ[0])} to ${pct(dqOverQ[1])} %)` : "";
    return `Smeared by the instrument resolution: the model is averaged over the Gaussian dQ of each point${span}.`;
  }
  if (smearing === "slit") {
    return `Smeared by the slit: the model is averaged over the slit length dQl = ${slit === null ? "" : fmtNum(slit)} ${qUnit}, so the result is for the sample, not for the smeared curve. The slit width is not used.`;
  }
  return "Not smeared: no resolution column (dQ or dQl) was picked, so the model is compared with the data as if the instrument were perfect.";
}

const pct = (v: number): string => String(Number((100 * v).toPrecision(2)));
