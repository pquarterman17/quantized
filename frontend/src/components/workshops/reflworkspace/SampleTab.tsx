// Reflectometry workspace: the Sample tab. Today it holds the model table and the fit results one after the other; the sample
// lane rebuilds them as one table.

import type { SldPreset } from "../../../lib/types";
import HistoryBar from "./HistoryBar";
import MaterialPicker from "./MaterialPicker";
import MixturePane from "./MixturePane";
import ModelPane from "./ModelPane";
import ReflUncertainty from "./ReflUncertainty";
import ResultsPane from "./ResultsPane";
import SimulatePane from "./SimulatePane";
import SlabsImport from "./SlabsImport";
import { withSecondKept } from "./reflWsMixtureOps";
import type { useReflWsSession } from "./useReflWsSession";
import type { WsModel } from "./reflWsTypes";

type Session = ReturnType<typeof useReflWsSession>;

export default function SampleTab({ s, model, chipHost, selectedLayerId }: { s: Session; model: WsModel; chipHost: HTMLElement | null; selectedLayerId: string | null }) {
  const { run } = s;
  const presets: SldPreset[] = s.presets;
  const shown = (s.showingLive ? (run.history.records.find((r) => r.id === run.liveRecord?.id) ?? run.liveRecord) : run.history.selected) ?? null;
  return (
    <div className="qzk-wsw-tab" data-testid="ws-sample-tab">
      <MaterialPicker model={model} selectedId={selectedLayerId} presets={presets} onPick={s.setMaterial} />
      <SimulatePane model={model} presets={presets} />
      <SlabsImport presets={presets} onLoad={(loaded) => s.loadModel(withSecondKept(loaded, model))} />
      <ModelPane badges={s.badges} validate={s.validate} presets={presets} />
      <MixturePane model={model} presets={presets} hasStash={s.hasStash} edit={s.editModel} onToggle={s.toggleMixture} />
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
  );
}
