// The one-line quality verdict of a simultaneous peak fit ("Fit all
// together", the Peak analyzer's step ④, the Library result's overview) —
// the Peaks counterpart of Curve Fit's `curveFitStatus`/`poorFit`
// (components/workshops/curvefit/curveFitStatus.ts, UX audit 8 lane D).
//
// UX audit 9 #3: the eval-limited MATLAB-parity simplex stopped at R² 0.942 on
// a Si XRD scan whose least-squares optimum is 0.998, and the result read as
// a green "Current" with no warning. The fit now polishes that simplex
// (calc/peak_multifit_polish.py), and this verdict reads warn-tone when:
//  * the polish did not converge (`converged === false`) — its last point is
//    shown, without uncertainties (this includes a fit stopped by the
//    request's time budget);
//  * RMSE > 3× the detector's white-noise estimate of the data
//    (`noiseSigma`, calc/peak_noise.estimate_noise) — the residual is
//    structure, not noise. This is the PRIMARY quality rule: the audit's scan,
//    correctly fitted, sits at 1.65× (a linear background under a decaying
//    one), so 3× leaves margin; and it is scale-free where R² is not;
//  * R² < 0.98 — ONLY as a fallback when there is no usable noise estimate
//    (`noiseSigma` missing, non-finite or not positive; the backend sends null
//    where the estimate is at its floor). R² misfires on correct fits to
//    low-count Poisson data: two Gaussians (heights 100/60, baseline 5) drawn
//    as poisson(0.1·true) over 600 points fit correctly at R² 0.74–0.79 yet
//    RMSE/noise 0.95–2.0.
// A record without the fields (a fit saved before they existed, an
// independent per-peak fit) is judged on what it has; with nothing to judge
// the tone is "ok" and the text the bare metrics.
//
// Pure lib — no store, no React.

import { fmtR2, sigFigs } from "./fitValueFormat";

/** Fallback only (no noise estimate): a simultaneous fit below this R² is flagged. */
export const PEAK_POOR_R2 = 0.98;
/** The primary rule: RMSE exceeding this multiple of the data's noise is flagged. */
export const PEAK_NOISE_RATIO = 3;

export interface PeakFitQualityInput {
  R2: number | null | undefined;
  rmse: number | null | undefined;
  converged?: boolean | null;
  noiseSigma?: number | null;
  /** The background degree used and whether the fit chose it (the verdict says what to change). */
  bgDegree?: number | null;
  bgAuto?: boolean;
}

export interface PeakFitStatus {
  tone: "ok" | "warn";
  /** "R² 0.99768 · RMSE 19.9 (1.6× noise)", prefixed with the verdict when warn. */
  text: string;
  /** Each failed rule, in words; empty when the fit reads as good. */
  reasons: string[];
}

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** What a table export says about the fit as a whole when the window warns about it, in plain ASCII, else "". The
 *  per-row `review` column cannot carry this: a poor fit or one that did not converge is a fact of every row. */
export function peakFitVerdict(r: PeakFitQualityInput): string {
  const s = peakFitStatus(r);
  if (s.tone !== "warn") return "";
  const text = r.converged === false ? "Did not converge - no uncertainties" : `Poor fit (${s.reasons.join(", ")})`;
  return text.replace(/\u00d7/g, "x");
}

export function peakFitStatus(r: PeakFitQualityInput): PeakFitStatus {
  const reasons: string[] = [];
  const parts: string[] = [];
  if (fin(r.R2)) parts.push(`R² ${fmtR2(r.R2)}`);
  const ratio = fin(r.rmse) && fin(r.noiseSigma) && r.noiseSigma > 0 ? r.rmse / r.noiseSigma : null;
  if (fin(r.rmse)) parts.push(`RMSE ${sigFigs(r.rmse, 3)}${ratio === null ? "" : ` (${sigFigs(ratio, 2)}× noise)`}`);
  if (r.converged === false) reasons.push("did not converge");
  if (ratio !== null) {
    if (ratio > PEAK_NOISE_RATIO) reasons.push(`RMSE over ${PEAK_NOISE_RATIO}× noise`);
  } else if (fin(r.R2) && r.R2 < PEAK_POOR_R2) {
    reasons.push(`R² below ${PEAK_POOR_R2} (no noise estimate)`);
  }
  const metrics = parts.join(" · ");
  if (reasons.length === 0) return { tone: "ok", text: metrics, reasons };
  const bg = typeof r.bgDegree === "number" ? r.bgDegree : null;
  // What to change, said plainly: a typed degree may be too low for the scan's background; a chosen one has
  // already been raised as far as it helps, so the range or the seeds are what is left.
  const advice = bg === null ? "check the seeds, model and background"
    : r.bgAuto ? `the background degree ${bg} was chosen from the data and raising it further does not help: check the seeds, the model or narrow the range`
      : `background degree ${bg} may not follow this scan: tick "Choose background degree from the data" or raise it (try ${Math.min(bg + 2, 6)})`;
  const verdict = r.converged === false
    ? `Did not converge — no uncertainties; ${advice}`
    : `Poor fit (${reasons.join(", ")}) — ${advice}`;
  return { tone: "warn", text: metrics ? `${verdict} · ${metrics}` : verdict, reasons };
}
