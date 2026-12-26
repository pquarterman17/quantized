// The Peak analyzer's footer: Back, and the step's one primary (Next on steps
// 1-3, Fit on 4 (Next beside it until fitted), Add to report on 5 with Done beside it.

import ToolFooter, { type ToolPrimary } from "../../overlays/ToolFooter";
import { Button } from "../../primitives";
import { fitRunningBlock } from "./peakNavGate";
import { WIZARD_STEPS, type PeakWizardState } from "./usePeakWizard";
import Icon from "../../primitives/Icon";
import { ARROW_LEFT, ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

/** Step ④'s run: the classic engine's fit, or the model engine's (cancellable). */
function fitStep(w: PeakWizardState): { fitted: boolean; run: ToolPrimary } {
  const m = w.model;
  if (m.engine !== "model") {
    return { fitted: !!w.fitResult, run: { label: w.fitResult ? "Refit" : "Fit", busy: w.fitBusy, busyLabel: "Fitting…", run: () => void w.runFit() } };
  }
  const why = m.publishing ? "publishing to the peak table — wait for it to finish"
    : m.problems.length > 0 ? "fix the parameter table (step 3) first"
    : m.setup.shapes.length === 0 ? "no peaks to fit — find or add at least one peak first" : null;
  return {
    fitted: !!m.result && !m.stale,
    run: { label: m.result ? "Refit" : "Fit", busy: m.busy, busyLabel: "Fitting…", cancel: m.cancel, disabledReason: why, run: () => void m.run() },
  };
}

export default function PeakWizardFooter({ w, nextBlock, onDone }: {
  w: PeakWizardState;
  /** Why Next is off on this step, or null. */
  nextBlock: string | null;
  onDone: () => void;
}) {
  const last = w.step === WIZARD_STEPS.length - 1;
  const fit = w.step === 3 ? fitStep(w) : null;
  const next: ToolPrimary = { label: "Next", run: w.next, disabledReason: nextBlock };
  const integrate = w.recipe.report.mode === "integrate";
  const report: ToolPrimary = {
    label: "Add to report",
    busy: w.reportBusy,
    busyLabel: "Adding…",
    run: () => void w.toReport(),
    disabledReason: integrate ? (w.integrateResult ? null : "Integrate first.") : w.canReportFit ? null : (w.reportBlock ?? "Run the fit first (step 4)."),
    shownReason: w.reportBlock,
  };
  const primary = fit ? (fit.fitted ? next : fit.run) : last ? report : next;
  const back = fitRunningBlock(w);
  return (
    <ToolFooter primary={primary}>
      {w.step > 0 && (
        <Button size="sm" disabled={back !== null} title={back ?? undefined} onClick={w.back}>
          <span><Icon d={ARROW_LEFT} /> Back</span>
        </Button>
      )}
      {fit?.fitted && <Button size="sm" disabled={fit.run.busy || !!fit.run.disabledReason} onClick={fit.run.run}>Refit</Button>}
      {/* Not fitted yet: moving on stays possible (the integrate-only report needs no fit). */}
      {fit && !fit.fitted && (
        <Button size="sm" disabled={nextBlock !== null} title={nextBlock ?? undefined} onClick={w.next}>
          <span>Next <Icon d={ARROW_RIGHT} /></span>
        </Button>
      )}
      {last && <Button size="sm" onClick={onDone}>Done</Button>}
    </ToolFooter>
  );
}
