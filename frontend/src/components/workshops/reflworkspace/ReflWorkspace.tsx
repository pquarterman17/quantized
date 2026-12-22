// The reflectometry workspace: one screen with the data and model (left), the
// R(Q) plot with its residual strip (centre), the SLD profile, and the fit
// results (right). The panes are fixed in a grid; nothing floats over a plot.
// All wiring lives in useReflWsSession; this file only lays the panes out.

import { useEffect, useRef, useState } from "react";

import { useEscapeSurface } from "../../../lib/escapeStack";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import HelpButton from "../../primitives/HelpButton";
import DataPane from "./DataPane";
import GlobalsPane from "./GlobalsPane";
import SimulatePane from "./SimulatePane";
import HistoryBar from "./HistoryBar";
import MaterialPicker from "./MaterialPicker";
import MixturePane from "./MixturePane";
import ModelPane from "./ModelPane";
import SlabsImport from "./SlabsImport";
import PlotsPane from "./PlotsPane";
import ReflUncertainty from "./ReflUncertainty";
import ResultsPane from "./ResultsPane";
import RunBar, { RunButton } from "./RunBar";
import SldPane from "./SldPane";
import { withSecondKept } from "./reflWsMixtureOps";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsView } from "../../../store/reflWsView";
import { useReflWsStrip } from "./useReflWsStrip";
import { useReflWsSession } from "./useReflWsSession";
import type { Radiation } from "./reflWsTypes";
import "./reflWorkspace.css";

export default function ReflWorkspace({ onClose, hosted = false }: { onClose: () => void; hosted?: boolean }) {
  const s = useReflWsSession();
  const selectedLayerId = useReflWorkspace((st) => st.selectedLayerId);
  const selectLayer = useReflWorkspace((st) => st.selectLayer);
  const chosen = useReflWorkspace((st) => st.selectedSample);
  const magUnit = useReflWsView((st) => st.magUnit);
  const setMagUnit = useReflWsView((st) => st.setMagUnit);
  // A window never closes on Escape; the Stage tab does, like the other workspaces.
  useEscapeSurface("workspace", () => {
    if (hosted) return false;
    onClose();
    return true;
  });
  const { model, run } = s;
  // The status chip is the workspace header's, drawn by the results pane that owns its messages.
  const [chipHost, setChipHost] = useState<HTMLElement | null>(null);
  const runRef = useRef<HTMLDivElement>(null);
  // A finished fit puts its results at the top of the pane that holds them (the plots never move).
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !run.busy) runRef.current?.querySelector('[data-testid="ws-results"]')?.scrollIntoView?.({ block: "start" });
    wasBusy.current = run.busy;
  }, [run.busy]);
  const why = s.problems[0] ?? null;
  const strips = useReflWsStrip(s.model, s.showingLive ? run.result : null, s.showingLive ? null : run.history.selected, chosen);
  // The record the results describe: the live fit as the library holds it now (with any posterior), else the picked saved fit.
  const shown = (s.showingLive ? (run.history.records.find((r) => r.id === run.liveRecord?.id) ?? run.liveRecord) : run.history.selected) ?? null;

  return (
    <section className="qzk-wsw" aria-labelledby="refl-ws-title">
      <header className="qzk-wsw-head">
        <h1 id="refl-ws-title" className={hosted ? "qzk-wsw-vh" : undefined}>Reflectometry</h1>
        <span className="qzk-wsw-alpha" title="Not final, but ready to try.">Alpha</span>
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
        {model && (
          <span className="qzk-wsw-run-strip">
            <RunButton run={run} canRun={s.problems.length === 0 && !run.busy} whyNot={why} />
            <span className="qzk-wsw-chip" ref={setChipHost} />
          </span>
        )}
        <HelpButton topic="refl-workspace" label="the reflectometry workspace" />
        {!hosted && <button type="button" className="qz-btn" onClick={onClose}>Back to plot</button>}
      </header>
      {!model ? (
        <div className="qzk-wsd-note" style={{ padding: 16 }}>Loading the materials…</div>
      ) : (
        <div className="qzk-wsw-main">
          <div className="qzk-wsw-grid">
            <div className="qzk-wsw-left qzk-wsw-col" aria-label="data and model">
              <DataPane data={model.data} datasets={s.datasets} samples={model.samples} settings={s.settings} lambda={s.lambda} scaleNote={s.scaleNote} edits={s.dataEdits} />
              <MaterialPicker model={model} selectedId={selectedLayerId} presets={s.presets} onPick={s.setMaterial} />
              <GlobalsPane />
              <SimulatePane model={model} presets={s.presets} />
              <SlabsImport presets={s.presets} onLoad={(loaded) => s.loadModel(withSecondKept(loaded, model))} />
              <ModelPane badges={s.badges} validate={s.validate} presets={s.presets} />
              <MixturePane model={model} presets={s.presets} hasStash={s.hasStash} edit={s.editModel} onToggle={s.toggleMixture} />
            </div>
            <div className="qzk-wsw-right">
              <div className="qzk-wsw-plots">
                <PlotsPane input={s.plotInput} />
              </div>
              <div className="qzk-wsw-sld">
                <SldPane input={s.plotInput} strips={strips} selectedLayerId={selectedLayerId} onSelectLayer={selectLayer} chosen={chosen} unit={magUnit} onUnit={setMagUnit} />
              </div>
            </div>
            <div className="qzk-wsw-results qzk-wsw-col" ref={runRef} aria-label="fit and results">
              <RunBar run={run} />
              {s.problems.length > 0 && (
                <ul className="qzk-wsw-problems" aria-label="why the fit cannot run">
                  {s.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              <HistoryBar history={run.history} onApply={s.applyValues} onRestore={() => run.history.restore()} pickerOnly={s.showingLive} applyBlocked={s.savedApplyBlocked(run.history.selected)} />
              <ResultsPane
                result={(s.showingLive ? run.result : run.history.selected?.result) ?? null}
                live={s.showingLive}
                running={run.busy}
                chipHost={chipHost}
                stale={s.showingLive && run.stale}
                error={run.error}
                blocked={s.problems[0] ?? null}
                uncertainty={shown && <ReflUncertainty dream={run.dream} record={shown} runDream={run.runDream} blockedReason={run.dreamBlocked(shown)} names={s.ctx} />}
                context={s.ctx}
                startingChi2={s.startingChi2}
                actions={{
                  onApply: s.applyToModel,
                  onAddToReport: () => void run.addToReport(),
                  onAddCurves: run.addCurves,
                  onSendToFigure: run.sendToFigure,
                  onOpenLogPlot: run.openLogPlot,
                  onOverlay: run.history.showOverlay,
                  reporting: run.history.reporting,
                  curvesAdded: run.curvesAdded,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
