// Shared convergence guard for every Curve Fit result surface. The parity
// fitter returns exitFlag=0 when Nelder-Mead stopped unsuccessfully; results
// remain inspectable, but must never look like a trustworthy completed fit.
// The fitter's own `warnings` (e.g. a parameter that never left its start --
// fitting audit #2) are listed under the banner, naming what went wrong. A
// converged fit can warn too: those are a warn-coloured note, with the centred
// form when the listed powers of x cannot rebuild the curve.

import { scaledFormula, scaledPolynomial } from "../../../lib/polyEval";
import type { CalcResult } from "../../../lib/types";

export default function FitConvergenceWarning({ result }: { result: CalcResult | null }) {
  if (!result) return null;
  const details = Array.isArray(result.warnings)
    ? result.warnings.filter((w): w is string => typeof w === "string")
    : [];
  const failed = result.exitFlag === 0;
  const scaled = scaledPolynomial(result);
  if (!failed && details.length === 0) return null;
  return (
    <div
      className="qzk-ds-meta qzk-msg"
      role={failed ? "alert" : "status"}
      style={{ marginTop: 10, color: failed ? "var(--danger)" : "var(--warn)", userSelect: "text", overflowWrap: "anywhere" }}
    >
      {failed && "Fit did not converge; the parameters and statistics may be unreliable."}
      {details.map((w) => (
        <div key={w} style={{ marginTop: 4 }}>
          {w}
        </div>
      ))}
      {scaled && <div style={{ marginTop: 4 }}>{scaledFormula(scaled)}</div>}
    </div>
  );
}
