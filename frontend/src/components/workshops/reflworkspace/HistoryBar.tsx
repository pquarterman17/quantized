// Reflectometry workspace: the dataset's saved fits (useReflFitHistory). Pick
// one to show it in the plots and results; apply its values, add it to the
// report, add its curves or send it to a figure page without re-running it.

import { fittedValues, type WsParamResult } from "./reflWsResults";
import type { RestoredSetup } from "../reflectivity/reflFitRestore";
import type { ReflFitHistory } from "../reflectivity/useReflFitHistory";
import "./reflWsPanes.css";

export default function HistoryBar({
  history,
  onApply,
  onRestore,
  pickerOnly = false,
}: {
  history: ReflFitHistory;
  /** Gets the saved fit's fitted values by wire name; the store owner applies them. */
  onApply?: (values: Record<string, number>) => void;
  onRestore?: (setup: RestoredSetup) => void;
  /** The live fit has its own buttons under its results: show only the picker and the data notice. */
  pickerOnly?: boolean;
}) {
  const { records, selected } = history;
  if (records.length === 0) return null;
  const when = (iso: string): string => iso.slice(0, 16).replace("T", " ");
  return (
    <div className="qzk-wsp" aria-label="saved fits" style={{ height: "auto" }}>
      <div className="qzk-wsr-bar">
        <label htmlFor="ws-history-pick" className="qzk-field-lbl" style={{ margin: 0 }}>
          Saved fits
        </label>
        <select id="ws-history-pick" className="qz-select" value={selected?.id ?? ""} onChange={(e) => history.pick(e.target.value || null)}>
          {records.map((r) => (
            <option key={r.id} value={r.id}>
              #{r.seq} · {when(r.fittedAt)}
            </option>
          ))}
        </select>
      </div>
      {selected && (history.issues.missing.length > 0 || history.issues.changed.length > 0) && (
        <div className="qzk-wsr-flag" role="note">
          {history.issues.missing.length > 0 ? "Some of this fit's data is no longer in the library." : "The data changed since this fit."}
        </div>
      )}
      {selected && !pickerOnly && (
        <div className="qzk-wsr-actions">
          <button type="button" className="qz-btn" disabled={!onApply} onClick={() => onApply?.(fittedValues(selected.result.parameters as WsParamResult[]))}>
            Apply to model
          </button>
          <button type="button" className="qz-btn" disabled={history.reporting} onClick={() => void history.addToReport(selected)}>
            Add to report
          </button>
          <button type="button" className="qz-btn" disabled={!selected.curves} onClick={() => history.addSavedCurves()}>
            {history.savedCurvesAdded ? "Fit curves added" : "Add fit curves"}
          </button>
          <button type="button" className="qz-btn" disabled={!selected.curves} onClick={history.sendSavedToFigure}>
            Send to figure page
          </button>
          {onRestore && (
            <button type="button" className="qz-btn" onClick={history.restore}>
              Restore setup
            </button>
          )}
        </div>
      )}
    </div>
  );
}
