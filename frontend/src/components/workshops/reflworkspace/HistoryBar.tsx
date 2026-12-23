// Reflectometry workspace: the dataset's saved fits (useReflFitHistory). Pick
// one to show it in the plots and results; apply its values, add it to the
// report, add its curves or send it to a figure page without re-running it.

import { formatNum } from "../reflectivity/reflFitModel";
import { decimationNote } from "../reflectivity/reflFitCurves";
import { fittedValues, type WsParamResult } from "./reflWsResults";
import type { RestoredSetup } from "../reflectivity/reflFitRestore";
import type { ReflFitHistory } from "../reflectivity/useReflFitHistory";
import SavedFitsCompare from "./SavedFitsCompare";
import "./reflWsPanes.css";

export default function HistoryBar({
  history,
  onApply,
  onRestore,
  pickerOnly = false,
  applyBlocked = null,
  wouldChange,
}: {
  history: ReflFitHistory;
  /** Gets the saved fit's fitted values by wire name; the store owner applies them. */
  onApply?: (values: Record<string, number>) => void;
  onRestore?: (setup: RestoredSetup) => void;
  /** The live fit has its own buttons under its results: show only the picker and the data notice. */
  pickerOnly?: boolean;
  /** Why the picked fit cannot be applied to the model as it is now, or null. */
  applyBlocked?: string | null;
  /** Whether writing these values into the table would change it: Apply is only offered when it would. */
  wouldChange?: (values: Record<string, number>) => boolean;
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
        <select id="ws-history-pick" className="qz-select" value={history.pickedId ?? ""} onChange={(e) => history.pick(e.target.value || null)}>
          {/* The plots draw the values in the table; a saved fit is drawn only when it is picked (or while the table holds exactly its values). */}
          <option value="">{selected ? "The table's values" : "Choose a saved fit…"}</option>
          {records.map((r) => (
            <option key={r.id} value={r.id}>
              #{r.seq} · {when(r.fittedAt)} · {r.result.objective.label} {formatNum(r.result.objective.value)}
            </option>
          ))}
        </select>
      </div>
      <SavedFitsCompare history={history} />
      {selected && !pickerOnly && (
        <div className="qzk-wsp-note">
          Saved fit #{selected.seq}: {selected.request.channels.length} {selected.request.channels.length === 1 ? "channel" : "channels"}, {selected.model.radiation === "xray" ? "X-ray" : "neutron"}
        </div>
      )}
      {selected && history.issues.missing.length > 0 && (
        <ul className="qzk-wsr-flag" role="alert">
          {history.issues.missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {selected && history.issues.changed.length > 0 && (
        <ul className="qzk-wsr-flag" role="note">
          {history.issues.changed.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {selected && !pickerOnly && (
        <div className="qzk-wsr-actions">
          {(!wouldChange || wouldChange(fittedValues(selected.result.parameters as WsParamResult[]))) && (
            <button type="button" className="qz-btn" disabled={!onApply || applyBlocked !== null} title={applyBlocked ?? undefined} onClick={() => onApply?.(fittedValues(selected.result.parameters as WsParamResult[]))}>
              Apply to model
            </button>
          )}
          <button type="button" className="qz-btn" disabled={history.reporting} onClick={() => void history.addToReport(selected)}>
            Add to report
          </button>
          <button type="button" className="qz-btn" disabled={!selected.curves} title="Draw the saved fitted curve over the data on its plot." onClick={history.showOverlay}>
            Overlay on data
          </button>
          <button type="button" className="qz-btn" disabled={!selected.curves || history.savedCurvesAdded} onClick={() => history.addSavedCurves()}>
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
      {selected && !pickerOnly && applyBlocked && (
        <div className="qzk-wsr-flag" role="note">
          Apply is unavailable: {applyBlocked}.
        </div>
      )}
      {selected && !pickerOnly && (
        <div className="qzk-wsp-note">
          {selected.curves ? (decimationNote(selected.curves) ?? "The fit's curves are stored with it.") : "This fit stored no curves: restore its setup and run it again to plot them."}
        </div>
      )}
    </div>
  );
}
