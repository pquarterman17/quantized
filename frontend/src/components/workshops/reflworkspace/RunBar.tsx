// Reflectometry workspace: how a fit starts. Run / Cancel, the fringe seed
// (ON by default), several starting points, global search, the iteration
// budget. (The uncertainty estimate sits with the results, ReflUncertainty.) The options
// are the legacy fit's own components; the state lives in useReflWsRun.

import FitMaxIterations from "../reflectivity/FitMaxIterations";
import FitStartsOption from "../reflectivity/FitStartsOption";
import FitStrategyOption from "../reflectivity/FitStrategyOption";
import type { ReflWsRun } from "./useReflWsRun";
import "./reflWsPanes.css";

export default function RunBar({ run, canRun, whyNot }: { run: ReflWsRun; canRun: boolean; whyNot?: string | null }) {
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
      </div>
      <FitStrategyOption value={run.strategy} onValue={run.setStrategy} disabled={run.busy || run.starts > 1} />
      <FitStartsOption starts={run.starts} onStarts={run.setStarts} disabled={run.busy} />
      <FitMaxIterations value={run.maxNfev} onValue={run.setMaxNfev} disabled={run.busy} />
      {run.error && (
        <div className="qzk-wsr-flag" role="alert">
          {run.error}
        </div>
      )}
    </div>
  );
}
