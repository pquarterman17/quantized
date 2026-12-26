// Reflectometry workspace: "Do I need this layer?" under a layer's row. A small button refits without the part (about 2 s, with
// progress and Cancel) and the answer stands under it: with and without side by side, the server's one sentence, the values that
// moved, and Keep / Remove it / Check thoroughly. The answer is stamped with the table it was made from and says so when the
// table has changed. The explanations are on hover.

import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import type { LayerCheckPart, LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import { useEffect, useState } from "react";

import { judgeRange } from "../../../lib/api/reflectivityLayercheck";
import { useCheckContext } from "./LayerCheckContext";
import { checkRows, movedValues, named, STATE_COLOUR, STATE_MARK, STATE_WORD } from "./reflWsCheckView";
import { cancelCheck, partKey, runCheck, stampOf, useReflWsChecks } from "./reflWsCheck";
import "./reflWsCheck.css";
import Icon from "../../primitives/Icon";
import { CLOSE } from "../../../lib/glyphPaths";

const THOROUGH = "Also weighs how much the model gains from having it, over all the values it could take. Ten to thirty seconds.";
const removeTip = (stale: boolean): string => (stale ? "The table has changed since this check: check again first." : "Takes it out of the table and puts the refitted smaller model in. One Undo step.");
const num3 = (v: number | null): string => (v === null ? "far from 1" : String(Number(v.toPrecision(3))));

/** The numbers behind the sentence, for the hover. */
function details(r: LayerCheckResult, layerNames: string[]): string {
  const bits = [...r.warnings, r.verdict.hint ?? "", r.verdict.statistic !== undefined ? `Evidence for it: ${Number(r.verdict.statistic.toPrecision(3))} (natural-log units).` : ""];
  return named(bits.filter(Boolean).join(" "), layerNames);
}

export default function LayerCheckPanel({
  part,
  layerId,
  button,
  onRemove,
  removeWord = "Remove it",
  tip,
}: {
  part: LayerCheckPart;
  layerId: string | null;
  /** The button's words ("Do I need this layer?"). */
  button: string;
  /** Puts the smaller model into the table, as one Undo step. */
  onRemove: (result: LayerCheckResult) => void;
  removeWord?: string;
  /** What the button does here, for hover (a layer in a repeated block goes from every period). */
  tip?: string;
}) {
  const { plan, reduced, fitReduced } = useCheckContext();
  const datasets = useApp((s) => s.datasets);
  const resolve = useApp((s) => s.resolveDataset);
  const [range, setRange] = useState<[number, number] | null>(null);
  useEffect(() => {
    let on = true;
    void judgeRange().then((r) => on && setRange(r));
    return () => {
      on = false;
    };
  }, []);
  const tooPoor = range !== null && reduced !== null && (reduced < range[0] || reduced > range[1]);
  const key = partKey(part, layerId);
  const entry = useReflWsChecks((s) => s.entries[key]);
  const drop = useReflWsChecks((s) => s.put);
  const model = useReflWorkspace((s) => s.model);
  const names = { layerNames: model?.layers.map((l) => l.name) ?? [], secondLayerNames: model?.mixture?.layers.map((l) => l.name) ?? [] };
  const stale = entry?.phase === "done" && plan !== null && entry.stamp !== stampOf(plan);
  const go = (thorough: boolean): void => {
    if (plan) void runCheck(key, plan, part, thorough, datasets, resolve);
  };
  const anyFree = plan?.request.parameters.some((p) => (p as { vary?: boolean }).vary === true) ?? false;
  const why = !plan ? "The model cannot be fitted yet." : !anyFree ? "Tick the values the fit should move first." : tooPoor ? "Get a good fit first: the reduced chi-squared is far from 1." : null;
  const result = entry?.result;
  const needed = result?.verdict.state === "supported";
  // The "With" fit must be the fit on show: a refit that comes out worse by more than 1e-3 has not reproduced it.
  const withRed = result?.fits.with.reduced_chi2 ?? null;
  const notSame = result !== undefined && !stale && fitReduced != null && withRed !== null && withRed > fitReduced * (1 + 1e-3);
  const moved = result ? movedValues(result, names) : [];
  const remove = (): void => {
    if (!result) return;
    onRemove(result);
    drop(key, null);
  };
  return (
    <div className="qzk-wck" data-testid="ws-check" data-state={result?.verdict.state ?? entry?.phase ?? "idle"}>
      {(!entry || entry.phase === "error") && (
        <div className="qzk-wck-line">
          <button type="button" className="qzk-wck-btn" disabled={why !== null} data-tip={button} data-tip-desc={why ?? tip ?? "Refits the model without it and compares the two fits. About two seconds."} onClick={() => go(false)}>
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
      {result && entry && result.error_scale.judge && notSame && (
        <div className="qzk-wck-line" role="note">
          <span className="qzk-wck-sentence">Can't be trusted: the fit with it does not reproduce the fit on show. Fit again first.</span>
          <button type="button" className="qzk-wck-x" aria-label="Close" data-tip="Close" onClick={() => drop(key, null)}><Icon d={CLOSE} /></button>
        </div>
      )}
      {result && entry && !result.error_scale.judge && (
        <div className="qzk-wck-line" role="note">
          <span className="qzk-wck-sentence">Get a good fit first: reduced chi-squared is {num3(result.error_scale.reduced)}.</span>
          <button type="button" className="qzk-wck-x" aria-label="Close" data-tip="Close" onClick={() => drop(key, null)}><Icon d={CLOSE} /></button>
        </div>
      )}
      {result && entry && result.error_scale.judge && !notSame && (
        <div className="qzk-wck-answer">
          <div className="qzk-wck-verdict" style={{ ["--qzk-state" as string]: STATE_COLOUR[result.verdict.state] }}>
            <span className="qzk-wck-mark" aria-hidden="true">{STATE_MARK[result.verdict.state]}</span>
            <span className="qzk-wck-word">{STATE_WORD[result.verdict.state]}</span>
            <span className="qzk-wck-sentence">{named(result.verdict.message, names.layerNames)}</span>
            <span className="qzk-wck-info" tabIndex={0} role="img" aria-label="More about this answer" data-tip="More about this answer" data-tip-desc={details(result, names.layerNames)}>?</span>
            <button type="button" className="qzk-wck-x" aria-label="Close" data-tip="Close" onClick={() => drop(key, null)}><Icon d={CLOSE} /></button>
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
              {checkRows(result).map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{r.with}</td>
                  <td>{r.without}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {moved.length > 0 && (
            <div className="qzk-wck-moved">
              Without it, these change:
              <ul>
                {moved.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="qzk-wck-line">
            {needed ? (
              <>
                {result.verdict.kind === "quick" && <button type="button" className="qzk-wck-btn" data-tip="Check thoroughly" data-tip-desc={THOROUGH} onClick={() => go(true)}>Check thoroughly</button>}
                <button type="button" className="qzk-wck-plain" disabled={stale} data-tip={removeWord} data-tip-desc={removeTip(stale)} onClick={remove}>{removeWord}</button>
              </>
            ) : (
              <>
                <button type="button" className="qzk-wck-btn" disabled={stale} data-tip={removeWord} data-tip-desc={removeTip(stale)} onClick={remove}>{removeWord}</button>
                {result.verdict.kind === "quick" && <button type="button" className="qzk-wck-btn" data-tip="Check thoroughly" data-tip-desc={THOROUGH} onClick={() => go(true)}>Check thoroughly</button>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
