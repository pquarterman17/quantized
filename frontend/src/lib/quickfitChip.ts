// The ROI-gadget chip's text: the mode picker's labels and the compact fit
// readout. Split out of `lib/quickfit.ts` (bundle diet slice 20,
// plans/BUNDLE_HEADROOM.md): only the lazy `Stage/PlotResultChips.tsx`
// renders them, while the eager store and gadget hook need the rest of
// quickfit.ts. Import from this path, never re-exported through quickfit.ts
// (slice 18).

import { fmtNum } from "./format";
import type { GadgetMode } from "./quickfit";
import type { CalcResult } from "./types";

/** Human label for the mode picker. */
export const GADGET_MODE_LABELS: Record<GadgetMode, string> = {
  fit: "Fit",
  integrate: "Integrate",
  stats: "Stats",
  differentiate: "Differentiate",
  fft: "FFT",
  cursors: "Cursors",
  intersect: "Intersect",
  levelcrossing: "Level crossings",
  interpolate: "Interpolate",
  risetime: "Rise time",
};

/** The model's own name for each fitted value (the fit response's `paramNames`),
 *  "p0", "p1"… only for a result that carries none (one saved before the fit
 *  named them). */
export function qfitParamNames(result: CalcResult | null): string[] {
  const params = Array.isArray(result?.params) ? (result!.params as unknown[]) : [];
  const named = result?.paramNames;
  const ok = Array.isArray(named) && named.length === params.length && named.every((n) => typeof n === "string" && n !== "");
  return ok ? (named as string[]) : params.map((_, i) => `p${i}`);
}

/** Compact "m=1.23±0.04  b=0.01±0.00" text for the chip, each value under the
 *  model's own parameter name. Empty string when there are no params to show. */
export function formatQfitParams(result: CalcResult | null): string {
  if (!result) return "";
  const names = qfitParamNames(result);
  const params = Array.isArray(result.params) ? (result.params as number[]) : [];
  const errors = Array.isArray(result.errors) ? (result.errors as (number | null)[]) : [];
  return params
    .map((p, i) => {
      const e = errors[i];
      const ev = typeof e === "number" && Number.isFinite(e) ? `±${fmtNum(e)}` : "";
      return `${names[i]}=${fmtNum(p)}${ev}`;
    })
    .join("  ");
}
