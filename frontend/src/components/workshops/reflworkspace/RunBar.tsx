// Reflectometry workspace: how a fit starts. Run / Cancel, the fringe seed
// (ON by default), several starting points, global search, the iteration
// budget, and "Estimate uncertainty (DREAM)" for the fit on show. The options
// are the legacy fit's own components; the state lives in useReflWsRun.

import FitMaxIterations from "../reflectivity/FitMaxIterations";
import FitStartsOption from "../reflectivity/FitStartsOption";
import FitStrategyOption from "../reflectivity/FitStrategyOption";
import type { ReflWsRun } from "./useReflWsRun";
import "./reflWsPanes.css";

export default function RunBar({ run, canRun, whyNot }: { run: ReflWsRun; canRun: boolean; whyNot?: string | null }) {
  const { dream, liveRecord } = run;
  const dreamWhy = liveRecord ? run.dreamBlocked(liveRecord) : "Run a fit first.";
  const pct = dream.progress == null ? null : Math.round(dream.progress * 100);
  return (
    <div className="qzk-wsp" aria-label="run the fit" style={{ height: "auto" }}>
      <div className="qzk-wsr-actions">
        {run.busy ? (
          <button type="button" className="qz-btn" onClick={run.cancel}>
            Cancel
          </button>
        ) : (
          <button type="button" className="qz-btn qz-btn-primary" disabled={!canRun} title={whyNot ?? undefined} onClick={() => void run.run()}>
            Run fit
          </button>
        )}
        <button
          type="button"
          className="qz-btn"
          disabled={!liveRecord || !!dreamWhy || run.busy || dream.busy}
          title={dreamWhy ?? "Sample the posterior: error bars that do not assume the fit is a parabola."}
          onClick={() => liveRecord && void run.runDream(liveRecord)}
        >
          Estimate uncertainty (DREAM)
        </button>
        {dream.busy && (
          <button type="button" className="qz-btn" onClick={() => void dream.cancel()}>
            Cancel estimate{pct == null ? "" : ` (${pct}%)`}
          </button>
        )}
      </div>
      <FitStrategyOption value={run.strategy} onValue={run.setStrategy} disabled={run.busy || run.starts > 1} />
      <FitStartsOption starts={run.starts} onStarts={run.setStarts} disabled={run.busy} />
      <FitMaxIterations value={run.maxNfev} onValue={run.setMaxNfev} disabled={run.busy} />
      {run.error && (
        <div className="qzk-wsr-flag" role="alert">
          {run.error}
        </div>
      )}
      {dream.error && dream.errorFor === liveRecord?.id && (
        <div className="qzk-wsr-flag" role="alert">
          {dream.error}
        </div>
      )}
    </div>
  );
}
