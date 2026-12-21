// Reflectivity workshop — Fit mode body: data binding, parameter table,
// Run/Cancel, the error line and the results with their follow-up actions.
// Thin: all state lives in useReflFit (owned by ReflectivityPanel so it
// survives a Model ⇄ Fit switch). Slice 3: the history picker, and a saved
// fit (SavedFit) whenever the picked fit is not the one just run.

import { useMemo } from "react";

import { Button } from "../../primitives";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import FitDataBinding from "./FitDataBinding";
import FitParamTable from "./FitParamTable";
import FitResults from "./FitResults";
import FitMixtureOption from "./FitMixtureOption";
import FitSlabsLoad from "./FitSlabsLoad";
import FitMaxIterations from "./FitMaxIterations";
import FitStrategyOption from "./FitStrategyOption";
import FitStartsOption from "./FitStartsOption";
import ReflFitPlots from "./ReflFitPlots";
import { liveCurves } from "./reflFitCurves";
import ReflUncertainty from "./ReflUncertainty";
import SavedFit, { FitHistoryPicker } from "./SavedFit";
import type { ReflFitState } from "./useReflFit";
import type { ReflMixtureState } from "./useReflMixture";
import type { ModelLayer, Radiation } from "./useReflectivity";
import type { SldPreset } from "../../../lib/types";

const SECTION = { marginTop: 12, marginBottom: 6 } as const;

/** `blocked`: why this model cannot be fitted (a graded layer it cannot
 *  slice, reflGraded.ts `gradedFitBlock`), shown as a note. */
export interface MixtureProps {
  mixture: ReflMixtureState;
  first: ModelLayer[];
  presets: SldPreset[];
  radiation: Radiation;
}

export default function ReflFitView({ fit, blocked = null, mix, onLoadSlabs }: { fit: ReflFitState; blocked?: string | null; mix?: MixtureProps; onLoadSlabs?: (layers: ModelLayer[]) => void }) {
  const lambdaMissing = fit.settings.xKind === "twotheta" && fit.lambda == null;
  const h = fit.history;
  const live = fit.result != null && (h.pickedId === null || h.pickedId === fit.liveRecord?.id);
  // The live fit's record as the store holds it NOW (with any posterior).
  const liveRecord = h.records.find((r) => r.id === fit.liveRecord?.id) ?? fit.liveRecord;
  // One object per result, so the plots rebuild only when the fit changes.
  const curves = useMemo(() => (fit.result ? liveCurves(fit.result) : null), [fit.result]);
  return (
    <div>
      <div className="qzk-field-lbl" style={SECTION}>Data</div>
      <FitDataBinding fit={fit} />

      {onLoadSlabs && <FitSlabsLoad label="Load layers from refl1d slabs" disabled={fit.busy} onLoad={onLoadSlabs} />}
      {mix && <FitMixtureOption {...mix} disabled={fit.busy} />}

      <div className="qzk-field-lbl" style={SECTION}>Parameters</div>
      <FitParamTable rows={fit.params} onChange={fit.setParam} />

      <FitStartsOption starts={fit.starts} onStarts={(n) => { fit.setStarts(n); if (n > 1) fit.setStrategy("none"); }} disabled={fit.busy} />
      <FitStrategyOption value={fit.strategy} onValue={(c) => { fit.setStrategy(c); if (c !== "none") fit.setStarts(1); }} disabled={fit.busy} />
      <FitMaxIterations value={fit.maxNfev} onValue={fit.setMaxNfev} disabled={fit.busy} />
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <Button
          variant="primary"
          size="sm"
          disabled={fit.busy || fit.channels.length === 0 || lambdaMissing || blocked != null}
          onClick={() => void fit.run()}
        >
          {fit.busy ? "Fitting…" : "Run fit"}
        </Button>
        <Button size="sm" disabled={!fit.busy} onClick={fit.cancel}>
          Cancel
        </Button>
      </div>
      {blocked && (
        <div className="qzk-ds-meta qzk-msg" role="note" style={{ marginTop: 6, color: "var(--warn)" }}>
          {blocked}
        </div>
      )}

      {fit.error && (
        <div className="qzk-ds-meta qzk-msg" role="alert" style={{ marginTop: 10, color: "var(--danger)" }}>
          {fit.error}
        </div>
      )}

      <FitHistoryPicker fit={fit} showingLive={live} />
      {!live && <SavedFit fit={fit} />}

      {live && fit.result && (
        <>
          <div className="qzk-field-lbl" style={SECTION}>Result</div>
          {fit.stale && <OutOfDateNote block>the data, bindings, settings or parameters changed since this fit. Run the fit again.</OutOfDateNote>}
          <FitResults result={fit.result} />
          {curves && <ReflFitPlots curves={curves} weighting={fit.result.weighting} />}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            <Button size="sm" disabled={fit.applyBlocked != null || blocked != null} title={fit.applyBlocked ?? blocked ?? undefined} onClick={fit.applyToModel}>
              Apply to model
            </Button>
            <Button size="sm" disabled={fit.curvesAdded || fit.stale} onClick={() => void fit.addCurves()}>
              {fit.curvesAdded ? "Fit curves added" : "Add fit curves"}
            </Button>
            <Button size="sm" disabled={fit.stale} onClick={fit.openLogPlot}>
              Open log-Y plot
            </Button>
            <Button size="sm" disabled={fit.stale} title="Lay out data, model, residuals and SLD as linked figures on a new figure page." onClick={fit.sendToFigure}>
              Send to figure page
            </Button>
            {liveRecord && (
              <Button size="sm" disabled={h.reporting || fit.stale} title={fit.stale ? "The fit is out of date; pick it in the History to report the saved fit" : undefined} onClick={() => void h.addToReport(liveRecord)}>
                Add to report
              </Button>
            )}
          </div>
          {fit.applyBlocked && (
            <div className="qzk-ds-meta qzk-msg" role="note" style={{ marginTop: 6, color: "var(--warn)" }}>
              Apply is unavailable: {fit.applyBlocked}.
            </div>
          )}
          <div className="qzk-helptext" style={{ marginTop: 6, color: "var(--text-faint)" }}>
            The fitted curve of channel 1 is overlaid on its dataset; the fit curves add every channel and SLD profile.
          </div>
          {liveRecord && <ReflUncertainty dream={fit.dream} record={liveRecord} />}
        </>
      )}
    </div>
  );
}
