// What a finished Curve Fit says about its weighting, in one sentence, for the
// Results tab and the app status line. A bound Y uncertainty is the default
// weighting (useCurveFit); an explicit "unweighted" on such data is the one case
// the note must call out: the error bars on screen were not used.

import type { FitWeighting } from "../../../lib/types";

/** `weight` = what the fit ran with (null = it ran unweighted); `boundLabel` = the label of the
 *  Y uncertainty column bound to the fitted channel, if any; `labelOf` names a column index. */
export function weightSummary(
  weight: FitWeighting | null,
  boundLabel: string | null,
  labelOf: (key: number) => string | undefined,
  boundIssue: string | null = null,
): string | null {
  if (weight && weight.mode !== "none") {
    if (weight.mode === "poisson") return "Weighted by Poisson √N";
    const name = weight.errKey != null ? labelOf(weight.errKey) : undefined;
    if (weight.mode === "direct") return name ? `Weighted by ${name} (direct weights)` : "Weighted (direct weights)";
    return name ? `Weighted by ${name}` : "Weighted";
  }
  if (boundLabel && boundIssue) return `Unweighted: the bound uncertainty ${boundLabel} cannot weight this fit, ${boundIssue.replace(/ — fitting unweighted$/, "")}`;
  return boundLabel ? `Unweighted: the bound uncertainty ${boundLabel} was not used (Advanced ▸ Weighting)` : null;
}
