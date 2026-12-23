// Reflectometry workspace: "Do I need this layer?" under a layer's row. A small button refits without the part (about 2 s, with
// progress and Cancel) and the answer stands under it: with and without side by side, the server's one sentence, the values that
// moved, and Keep / Remove it / Check thoroughly. The answer is stamped with the table it was made from and says so when the
// table has changed. The explanations are on hover.

import { useReflWorkspace } from "../../../store/reflWorkspace";
import type { LayerCheckPart, LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import { useCheckPlan } from "./LayerCheckContext";
import { checkRows, STATE_COLOUR, STATE_MARK, STATE_WORD } from "./reflWsCheckView";
import { cancelCheck, partKey, runCheck, stampOf, useReflWsChecks } from "./reflWsCheck";
import "./reflWsCheck.css";

export default function LayerCheckPanel({
  part,
  layerId,
  button,
  onRemove,
  removeWord = "Remove it",
}: {
  part: LayerCheckPart;
  layerId: string | null;
  /** The button's words ("Do I need this layer?"). */
  button: string;
  /** Puts the smaller model into the table, as one Undo step. */
  onRemove: (result: LayerCheckResult) => void;
  removeWord?: string;
}) {
  const plan = useCheckPlan();
  const key = partKey(part, layerId);
  const entry = useReflWsChecks((s) => s.entries[key]);
  const drop = useReflWsChecks((s) => s.put);
  const model = useReflWorkspace((s) => s.model);
  const names = { layerNames: model?.layers.map((l) => l.name) ?? [], secondLayerNames: model?.mixture?.layers.map((l) => l.name) ?? [] };
  const stale = entry?.phase === "done" && plan !== null && entry.stamp !== stampOf(plan);
  const go = (thorough: boolean): void => {
    if (plan) void runCheck(key, plan, part, thorough);
  };
  const anyFree = plan?.request.parameters.some((p) => (p as { vary?: boolean }).vary === true) ?? false;
  const why = !plan ? "The model cannot be fitted yet." : anyFree ? null : "Tick the values the fit should move first.";
  const result = entry?.result;
  return (
    <div className="qzk-wck" data-testid="ws-check" data-state={result?.verdict.state ?? entry?.phase ?? "idle"}>
      {(!entry || entry.phase === "error") && (
        <div className="qzk-wck-line">
          <button type="button" className="qzk-wck-btn" disabled={why !== null} data-tip={button} data-tip-desc={why ?? "Refits the model without it and compares the two fits. About two seconds."} onClick={() => go(false)}>
            {button}
          </button>
          {entry?.phase === "error" && (
            <span className="qzk-wck-msg" role="alert">
              {entry.error}
            </span>
          )}
        </div>
      )}
      {entry?.phase === "running" && (
        <div className="qzk-wck-line" role="status">
          <span className="qzk-wck-bar" aria-hidden="true">
            <span style={{ width: `${Math.round(entry.progress * 100)}%` }} />
          </span>
          <span className="qzk-wck-msg">{entry.message || "working"}</span>
          <button type="button" className="qzk-wck-btn" onClick={() => cancelCheck(key)}>
            Cancel
          </button>
        </div>
      )}
      {result && entry && (
        <div className="qzk-wck-answer">
          <div className="qzk-wck-verdict" style={{ ["--qzk-state" as string]: STATE_COLOUR[result.verdict.state] }}>
            <span className="qzk-wck-mark" aria-hidden="true">{STATE_MARK[result.verdict.state]}</span>
            <span className="qzk-wck-word">{STATE_WORD[result.verdict.state]}</span>
            <span className="qzk-wck-sentence">{result.verdict.message}</span>
          </div>
          {stale && <div className="qzk-wck-old" role="note">Out of date: the table has changed since this check.</div>}
          <table className="qzk-wck-table" aria-label="With and without">
            <thead>
              <tr>
                <th scope="col"><span className="qz-sr-only">Value</span></th>
                <th scope="col">With</th>
                <th scope="col">Without</th>
              </tr>
            </thead>
            <tbody>
              {checkRows(result, names).map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{r.with}</td>
                  <td>{r.without}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.warnings.length > 0 && (
            <div className="qzk-wck-warn" data-tip="Notes" data-tip-desc={result.warnings.join(" ")} tabIndex={0}>
              {result.warnings.length === 1 ? "1 note" : `${result.warnings.length} notes`}
            </div>
          )}
          <div className="qzk-wck-line">
            <button type="button" className="qzk-wck-btn" onClick={() => drop(key, null)}>
              Keep
            </button>
            <button type="button" className="qzk-wck-btn" disabled={stale} data-tip={removeWord} data-tip-desc={stale ? "The table has changed since this check: check again first." : "Takes it out of the table and puts the refitted smaller model in. One Undo step."} onClick={() => { onRemove(result); drop(key, null); }}>
              {removeWord}
            </button>
            {result.verdict.kind === "quick" && (
              <button type="button" className="qzk-wck-btn" data-tip="Check thoroughly" data-tip-desc="Also weighs how much the model gains by having it, over all the values it could take. Ten to thirty seconds." onClick={() => go(true)}>
                Check thoroughly
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
