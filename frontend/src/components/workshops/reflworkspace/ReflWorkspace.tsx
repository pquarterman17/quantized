// The reflectometry workspace: one screen with the data and model (left), the
// R(Q) plot with its residual strip (centre), the SLD profile, and the fit
// results (right). The panes are fixed in a grid; nothing floats over a plot.
// All wiring lives in useReflWsSession; this file only lays the panes out.

import { useEscapeSurface } from "../../../lib/escapeStack";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import HelpButton from "../../primitives/HelpButton";
import DataPane from "./DataPane";
import HistoryBar from "./HistoryBar";
import MaterialPicker from "./MaterialPicker";
import ModelPane from "./ModelPane";
import SlabsImport from "./SlabsImport";
import PlotsPane from "./PlotsPane";
import ResultsPane from "./ResultsPane";
import RunBar from "./RunBar";
import SldPane from "./SldPane";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsSession } from "./useReflWsSession";
import type { Radiation } from "./reflWsTypes";
import "./reflWorkspace.css";

export default function ReflWorkspace({ onClose, hosted = false }: { onClose: () => void; hosted?: boolean }) {
  const s = useReflWsSession();
  const selectedLayerId = useReflWorkspace((st) => st.selectedLayerId);
  // A window never closes on Escape; the Stage tab does, like the other workspaces.
  useEscapeSurface("workspace", () => {
    if (hosted) return false;
    onClose();
    return true;
  });
  const { model, run } = s;
  const why = s.problems[0] ?? null;

  return (
    <section className="qzk-wsw" aria-labelledby="refl-ws-title">
      <header className="qzk-wsw-head">
        <h1 id="refl-ws-title" className={hosted ? "qzk-wsw-vh" : undefined}>Reflectometry</h1>
        {model && (
          <>
            <label className="qzk-field-lbl">Radiation</label>
            <SegmentedControl<Radiation>
              options={[{ value: "xray", label: "X-ray" }, { value: "neutron", label: "Neutron" }]}
              value={model.radiation}
              onChange={s.setRadiation}
            />
          </>
        )}
        <HelpButton topic="refl-workspace" label="the reflectometry workspace" />
        {!hosted && <button type="button" className="qz-btn" onClick={onClose}>Back to plot</button>}
      </header>
      {!model ? (
        <div className="qzk-wsd-note" style={{ padding: 16 }}>Loading the materials…</div>
      ) : (
        <div className="qzk-wsw-grid">
          <div className="qzk-wsw-left qzk-wsw-col" aria-label="data and model">
            <DataPane data={model.data} datasets={s.datasets} samples={model.samples} settings={s.settings} lambda={s.lambda} edits={s.dataEdits} />
            <MaterialPicker model={model} selectedId={selectedLayerId} presets={s.presets} onPick={s.setMaterial} />
            <SlabsImport model={model} presets={s.presets} onLoad={s.loadModel} />
            <ModelPane badges={s.badges} validate={s.validate} />
          </div>
          <div className="qzk-wsw-plots">
            <PlotsPane input={s.plotInput} />
          </div>
          <div className="qzk-wsw-sld">
            <SldPane input={s.plotInput} />
          </div>
          <div className="qzk-wsw-results qzk-wsw-col">
            <RunBar run={run} canRun={s.problems.length === 0 && !run.busy} whyNot={why} />
            {s.problems.length > 0 && (
              <ul className="qzk-wsw-problems" aria-label="why the fit cannot run">
                {s.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <HistoryBar history={run.history} onApply={s.applyValues} onRestore={() => run.history.restore()} pickerOnly={run.result !== null} />
            <ResultsPane
              result={run.result}
              running={run.busy}
              stale={run.stale}
              error={run.error}
              context={s.ctx}
              actions={{
                onApply: s.applyToModel,
                onAddToReport: () => void run.addToReport(),
                onAddCurves: run.addCurves,
                onSendToFigure: run.sendToFigure,
                reporting: run.history.reporting,
                curvesAdded: run.curvesAdded,
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
