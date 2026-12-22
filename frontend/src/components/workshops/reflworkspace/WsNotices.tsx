// Reflectometry workspace: what is wrong or still going on, in flow under the header: why a fit cannot run, how a fit or an
// uncertainty run failed, that an uncertainty run is going, and that one did not settle. Nothing here is a popup.

import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import type { ReflWsRun } from "./useReflWsRun";

/** The sentence for an uncertainty run that did not converge, or null: the time limit ran out, or the chains had not settled. */
export function dreamVerdict(record: ReflFitRecord | null): string | null {
  const c = record?.posterior?.convergence;
  if (!c || c.converged) return null;
  return c.stopped === "deadline"
    ? "The uncertainty run stopped at its time limit before it settled: read its intervals as provisional, or use fewer samples or curves."
    : "The uncertainty run did not settle (its chains still disagree): read its intervals as provisional.";
}

export default function WsNotices({ problems, run, shown }: { problems: string[]; run: ReflWsRun; shown: ReflFitRecord | null }) {
  const verdict = dreamVerdict(shown);
  const busy = run.dream.busy;
  if (problems.length === 0 && !run.error && !verdict && !busy && !run.dream.error) return null;
  return (
    <div className="qzk-wsw-notices" data-testid="ws-notices">
      {problems.length > 0 && (
        <ul className="qzk-wsw-problems" aria-label="why the fit cannot run">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {run.error && (
        <div className="qzk-wsr-flag" role="alert">
          {run.error}
        </div>
      )}
      {busy && (
        <div className="qzk-wsd-note" role="status" data-testid="ws-dream-running">
          Estimating the uncertainty{run.dream.progress != null ? `: ${Math.round(run.dream.progress * 100)} %` : "…"}
        </div>
      )}
      {run.dream.error && !busy && (
        <div className="qzk-wsr-flag" role="alert">
          {run.dream.error}
        </div>
      )}
      {verdict && !busy && (
        <div className="qzk-wsr-flag" role="note" data-testid="ws-dream-verdict">
          {verdict}
        </div>
      )}
    </div>
  );
}
