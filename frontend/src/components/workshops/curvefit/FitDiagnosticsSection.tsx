// Curve Fit — Diagnostics panel (lazy chunk). Collapsed by default; opening
// it asks /api/fitting/diagnostics about the current fit -- by its resultId,
// or by posting its y and residuals (lib/api/fitStats' fitDiagnosticsFor)
// (calc.fit_stats.fit_compare + residual_diagnostics) and lists the goodness-
// of-fit and residual statistics. Reduced χ², RMSE and AIC/AICc/BIC are the
// fit's OWN numbers (curve_fit, calc.fit_metrics) whenever the result carries
// them, so this panel and the fit summary can never disagree (fitting audit
// finding 16 -- they used to differ by a constant, and by weighting); the
// route's values are the fallback for an older result. RMSE is unweighted, in
// y units; a weighted fit also lists its weighted χ² (the minimised sum).
// R² is the fit's own too (weighted for a weighted fit, as in the summary
// above it — the route's is unweighted and read 0.33 beside the summary's
// 0.69 in the live check), and adj. R² is derived from that same R².

import { useEffect, useState } from "react";

import { DataTable } from "../../primitives/DataTable";
import type { DiagnosticsResult } from "../../../lib/api/fitStats";
import { fitDiagnosticsFor } from "../../../lib/api/fitDiagnosticsFor";
import { curveSourceOf, fullFitResult } from "../../../lib/fitCurve";
import { fmtNum as fmt } from "../../../lib/format";
import type { CalcResult } from "../../../lib/types";

interface Props {
  result: CalcResult;
  fitData: { x: number[]; y: number[]; dy?: number[] | null; weights?: number[] | null };
}

/** The fit's own metric when it has one, else the diagnostics route's. */
function own(result: CalcResult, key: string, fallback: number | null): number | null {
  const v = result[key];
  return typeof v === "number" ? v : fallback;
}

function rowsFor(d: DiagnosticsResult, result: CalcResult): string[][] {
  const c = d.compare;
  const r = d.residuals;
  const runs = r.runsTestZ == null ? "—" : `${fmt(r.runsTestZ)} (p ${fmt(r.runsTestP)})`;
  const weighted = typeof result.chiSq === "number" && typeof result.SSR === "number" && result.chiSq !== result.SSR;
  const r2 = own(result, "R2", c.R2);
  // Residual dof n - p (Origin / statsmodels / the fit report), p = every
  // fitted parameter (integration review item 1).
  const dofAdj = c.n - c.p;
  const adjR2 = typeof result.R2 === "number"
    ? (dofAdj > 0 ? 1 - ((1 - result.R2) * (c.n - 1)) / dofAdj : null)
    : c.adjR2;
  return [
    ["n / k", `${c.n} / ${c.p}`],
    [weighted ? "R² (weighted)" : "R²", fmt(r2)],
    ["adj. R²", fmt(adjR2)],
    ["reduced χ²", fmt(result.chiSqRed)],
    ...(weighted ? [["weighted χ²", fmt(result.chiSq)]] : []),
    ["RMSE (divided by N, y units)", fmt(own(result, "RMSE", c.rmse))],
    ["AIC", fmt(own(result, "AIC", c.aic))],
    ["AICc", fmt(own(result, "AICc", c.aicc))],
    ["BIC", fmt(own(result, "BIC", c.bic))],
    ["Durbin–Watson", fmt(r.durbinWatson)],
    ["runs test z", runs],
    ["skewness", fmt(r.skewness)],
    ["excess kurtosis (G2)", fmt(r.kurtosis)],
  ];
}

export default function FitDiagnosticsSection({ result, fitData }: Props) {
  const [open, setOpen] = useState(false);
  const [diag, setDiag] = useState<DiagnosticsResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDiag(null);
    setError(null);
    // A display-curve result (lib/fitCurve) has no residuals in memory: by
    // id they are not needed, and the fallback fetches them.
    const display = curveSourceOf(result) != null;
    if (!open || (!display && !Array.isArray(result.residuals))) return;
    const ctrl = new AbortController();
    const nParams = Number(result.nFree ?? (result.params as number[] | undefined)?.length ?? 0);
    // The fit's own weights (a direct column as given, or 1/dy²), so n, AIC
    // and the residual statistics cover the points the fit used — a
    // zero-weight outlier was being counted (integration review item 2).
    // By id the server applies the weights it fitted with (the same vector).
    // The Q-Q pairs are not shown here, so they come back thinned to 2.
    const arrays = async () => {
      const residuals = ((await fullFitResult(result, fitData.y)).residuals as (number | null)[] | undefined) ?? [];
      const weights = fitData.weights ?? (fitData.dy ? fitData.dy.map((d) => 1 / (d * d)) : null);
      return {
        y: fitData.y,
        residuals: residuals.map((v) => v ?? Number.NaN),
        ...(weights && weights.length === fitData.y.length ? { weights } : {}),
      };
    };
    fitDiagnosticsFor(result.resultId, nParams, arrays, { useWeights: true, qqPoints: 1 }, ctrl.signal)
      .then(setDiag)
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "diagnostics failed");
      });
    return () => ctrl.abort();
  }, [open, result, fitData]);

  return (
    <details
      style={{ marginTop: 10 }}
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="qzk-field-lbl">Diagnostics</summary>
      {error && (
        <div className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--danger)" }}>
          {error}
        </div>
      )}
      {open && !diag && !error && (
        <div className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--text-faint)" }}>
          computing diagnostics…
        </div>
      )}
      {diag && (
        <div style={{ marginTop: 6 }}>
          <DataTable columns={["diagnostic", "value"]} rows={rowsFor(diag, result)} />
          <div className="qzk-helptext" style={{ marginTop: 4, color: "var(--text-faint)" }}>
            AIC = 2k − 2 ln L (Gaussian likelihood on the fit&apos;s weighted χ²), the same value the fit reports.
          </div>
        </div>
      )}
    </details>
  );
}
