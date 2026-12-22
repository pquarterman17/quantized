// Reflectometry workspace: the options of a fit, in the band under the header (nothing floats over a plot). The options are the
// legacy fit's own components; the state lives in useReflWsRun. "Estimate uncertainty after the fit" shows how long that run
// would take, asked of the server from the request's own cost, and says when it would be cut at the limit.

import { Checkbox } from "../../primitives/Checkbox";
import FitMaxIterations from "../reflectivity/FitMaxIterations";
import FitStartsOption from "../reflectivity/FitStartsOption";
import FitStrategyOption from "../reflectivity/FitStrategyOption";
import ErrorsOption from "./ErrorsOption";
import { durationText } from "./reflWsHeaderText";
import type { DreamEstimate } from "./useDreamEstimate";
import type { ReflWsRun } from "./useReflWsRun";
import "./reflWsPanes.css";

export function estimateLine(e: DreamEstimate): string {
  if (e.why) return e.why;
  if (!e.estimate) return "Working out how long this takes…";
  const t = durationText(e.estimate.seconds);
  return e.estimate.reaches_deadline
    ? `About ${t}, so it stops at ${durationText(e.estimate.deadline_s)} and says it had not settled. Use fewer samples or curves.`
    : `About ${t} for this model and data.`;
}

export default function RunOptions({ run, estimate }: { run: ReflWsRun; estimate: DreamEstimate }) {
  return (
    <div className="qzk-wsw-runopts" role="group" aria-label="fit options" data-testid="ws-run-options">
      <FitStrategyOption value={run.strategy} onValue={run.setStrategy} disabled={run.busy || run.starts > 1} />
      <FitStartsOption starts={run.starts} onStarts={run.setStarts} disabled={run.busy} />
      <FitMaxIterations value={run.maxNfev} onValue={run.setMaxNfev} disabled={run.busy} />
      <ErrorsOption />
      <div className="qzk-wsw-runopts-dream">
        <Checkbox
          checked={run.dreamAfter}
          disabled={run.busy}
          onChange={run.setDreamAfter}
          title="Samples how well each value is known, after the fit; it can take minutes."
        >
          Estimate uncertainty after the fit
        </Checkbox>
        {run.dreamAfter && (
          <div className="qzk-wsd-note" role="note" data-testid="ws-dream-estimate" data-reaches-deadline={estimate.estimate?.reaches_deadline ? "true" : "false"}>
            {estimateLine(estimate)}
          </div>
        )}
      </div>
    </div>
  );
}
