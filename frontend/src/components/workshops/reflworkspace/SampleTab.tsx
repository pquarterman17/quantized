// Reflectometry workspace: the Sample tab. The layer table comes first (it is the model and the fit result in one), then the
// second domain, the saved fits and the last fit; what simulates the model into the library is one closed fold at the foot.

import type { SldPreset } from "../../../lib/types";
import HistoryBar from "./HistoryBar";
import MaterialPicker from "./MaterialPicker";
import MixturePane from "./MixturePane";
import ModelPane from "./ModelPane";
import ReflUncertainty from "./ReflUncertainty";
import ResultsPane from "./ResultsPane";
import SimulatePane from "./SimulatePane";
import { applyFitted } from "./reflWsModelOps";
import { withSecondKept } from "./reflWsMixtureOps";
import { tableValues } from "./reflWsTableState";
import type { useReflWsSession } from "./useReflWsSession";
import type { WsModel } from "./reflWsTypes";

type Session = ReturnType<typeof useReflWsSession>;

export default function SampleTab({ s, model, chipHost, selectedLayerId }: { s: Session; model: WsModel; chipHost: HTMLElement | null; selectedLayerId: string | null }) {
  const { run } = s;
  const presets: SldPreset[] = s.presets;
  const shown = (s.showingLive ? (run.history.records.find((r) => r.id === run.liveRecord?.id) ?? run.liveRecord) : run.history.selected) ?? null;
  const saved = s.showingLive ? null : run.history.selected;
  const table = tableValues(model, saved);
  return (
    <div className="qzk-wsw-tab" data-testid="ws-sample-tab">
      <ModelPane fitStale={s.run.stale} badges={s.badges} validate={s.validate} presets={presets} onSlabs={(loaded) => s.loadModel(withSecondKept(loaded, model))} />
      <MaterialPicker model={model} selectedId={selectedLayerId} presets={presets} onPick={s.setMaterial} />
      <MixturePane model={model} presets={presets} hasStash={s.hasStash} edit={s.editModel} onToggle={s.toggleMixture} />
      <HistoryBar history={run.history} onApply={s.applyValues} onRestore={() => run.history.restore()} pickerOnly={s.showingLive} applyBlocked={s.savedApplyBlocked(run.history.selected)} wouldChange={(values) => applyFitted(model, values) !== model} />
      <ResultsPane
        result={(s.showingLive ? run.result : run.history.selected?.result) ?? null}
        live={s.showingLive}
        running={run.busy}
        chipHost={chipHost}
        stale={s.showingLive && run.stale}
        table={table}
        error={run.error}
        blocked={s.problems[0] ?? null}
        uncertainty={shown && <ReflUncertainty dream={run.dream} record={shown} runDream={run.runDream} blockedReason={run.dreamBlocked(shown)} names={s.ctx} />}
        context={s.ctx}
        actions={{
          onAddToReport: () => void run.addToReport(),
          onAddCurves: run.addCurves,
          onSendToFigure: run.sendToFigure,
          onOpenLogPlot: run.openLogPlot,
          onOverlay: run.history.showOverlay,
          reporting: run.history.reporting,
          curvesAdded: run.curvesAdded,
        }}
      />
      <details className="qzk-wsw-simfold">
        <summary>Simulate</summary>
        <SimulatePane model={model} presets={presets} />
      </details>
    </div>
  );
}
