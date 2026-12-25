// Reflectometry workspace: what is wrong or still going on, in flow under the header: why a fit cannot run, how a fit or an
// uncertainty run failed, that an uncertainty run is going, and that one did not settle. Nothing here is a popup.

import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { nameParameters, type WsStatusInput } from "./reflWsStatus";
import type { ReflWsRun } from "./useReflWsRun";
import type { SavedConvergence } from "../reflectivity/reflPosterior";
import { misfitLine } from "./reflWsUncertaintyText";

/** The sentence for an uncertainty run not to be trusted, or null: its best draw is far from the data, the time limit ran out,
 *  or the chains had not settled. */
export function dreamVerdict(record: ReflFitRecord | null): string | null {
  const p = record?.posterior;
  return p ? [misfitLine(p), unsettled(p.convergence)].filter(Boolean).join(" ") || null : null;
}

function unsettled(c: SavedConvergence): string | null {
  if (c.converged) return null;
  return c.stopped === "deadline"
    ? "The uncertainty run stopped at its time limit before it settled: read its intervals as provisional, or use fewer samples or curves."
    : "The uncertainty run did not settle (its chains still disagree): read its intervals as provisional.";
}

export default function WsNotices({ problems, run, shown, names }: { problems: string[]; run: ReflWsRun; shown: ReflFitRecord | null; names?: WsStatusInput["names"] }) {
  // The engine's sentences name the wire cell ("L1.dead_above"): the screen names the layer ("Nickel dead layer above").
  const say = (text: string): string => nameParameters({ tone: "danger", text }, names).text;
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
          {say(run.error)}
        </div>
      )}
      {busy && (
        <div className="qzk-wsd-note" role="status" data-testid="ws-dream-running">
          Estimating the uncertainty{run.dream.progress != null ? `: ${Math.round(run.dream.progress * 100)} %` : "…"}
        </div>
      )}
      {run.dream.error && !busy && (
        <div className="qzk-wsr-flag" role="alert">
          {say(run.dream.error)}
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
