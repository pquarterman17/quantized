// Peak analyzer wizard (#31) — the stepper frame. Origin's Peak analyzer,
// re-imagined as a quantized workshop: five steps over the existing peak /
// baseline / fit calc, ending in a #36 report (or the #32 integrate-only
// path). All state lives in usePeakWizard so navigation never loses edits;
// clearing the overlays on close mirrors the Peaks workshop. The window opens
// docked in the side column (store/toolDock.ts), like Curve Fit.
//
// "Batch" mode (audit P2.4 slice 4, ./PeakBatchView) runs a saved recipe over
// many datasets. Once opened it stays MOUNTED (hidden) while the wizard is
// shown, so switching modes never cancels a running batch or drops its table.

import { useEffect, useState } from "react";

import ToolWindow from "../../overlays/ToolWindow";
import { floatingX } from "../../overlays/floatingX";
import { Button, Select } from "../../primitives";
import { onTabListKeyDown } from "../../../lib/tabListKeys";
import { useApp } from "../../../store/useApp";
import {
  StepFindPeaks,
  StepFitReview,
  StepModel,
  StepRangeBaseline,
  StepReport,
} from "./steps";
import { PEAK_WIZARD_WINDOW_ID } from "./usePeakCandidates";
import { usePeakWizard, WIZARD_STEPS } from "./usePeakWizard";
import WizardInputLine from "./WizardInputLine";
import { stepWindow } from "./wizardSegment";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";
import PeakBatchView from "./PeakBatchView";
import PeakWizardByLevel from "./PeakWizardByLevel";
import { fitRunningBlock } from "./peakNavGate";
import { useReopenScope } from "../resultcommit/useReopenSession";

export default function PeakWizardPanel() {
  const setOpen = useApp((s) => s.setPeakWizardOpen);
  const setBaselineOverlay = useApp((s) => s.setBaselineOverlay);
  const baselineIsFitted = useApp((s) => Boolean(s.baselineOverlay?.fitOf));
  const setPeakOverlay = useApp((s) => s.setPeakOverlay);
  const w = usePeakWizard();
  const plotX = useApp((s) => s.xKey);
  // "Open in Peak batch" (lane RO2): show Batch mode, and remount it per session so it seeds afresh.
  const reopenNonce = useReopenScope("peak-batch");
  const [mode, setMode] = useState<"wizard" | "batch">(reopenNonce ? "batch" : "wizard");
  const [batchOpened, setBatchOpened] = useState(reopenNonce > 0);
  useEffect(() => {
    if (reopenNonce) { setMode("batch"); setBatchOpened(true); }
  }, [reopenNonce]);
  const show = (m: "wizard" | "batch") => {
    setMode(m);
    if (m === "batch") setBatchOpened(true);
  };

  const close = () => {
    // The model fit and its fitted background are figure content (gap audit 5
    // lane C): they stay. The estimated baseline and the peak markers are
    // previews of the open wizard: they go.
    w.model.release();
    if (!baselineIsFitted) setBaselineOverlay(null);
    setPeakOverlay(null);
    setOpen(false);
  };

  // Nothing to fit: Next from step ② and the Model / Fit & review chips (③, ④)
  // are off, with the reason.
  const noPeaks = !w.candidates.some((c) => c.included);
  const noPeaksWhy = w.findBusy
    ? "finding peaks…"
    : w.findError
      ? `peak find failed (${w.findError}) — retry it or add a peak, then continue`
      : "no peaks to fit — find or add at least one peak first";
  // Step ② -> ③ and ③ -> ④ (a model-table "×" can delete the last peak in ③).
  // Step ④ -> ⑤ (Next) waits for a running fit, and so does every other way out
  // (chips, Back): ONE rule, peakNavGate.fitRunningBlock. Only the model engine's fit can be cancelled.
  const nextBlock = (w.step === 1 || w.step === 2) && noPeaks ? noPeaksWhy : fitRunningBlock(w);
  const chipBlock = (i: number) => ((i === 2 || i === 3) && noPeaks ? noPeaksWhy : fitRunningBlock(w, i));

  const stepBody = [
    <StepRangeBaseline key={`s0-${w.recipeRev}`} w={w} />,
    <StepFindPeaks key={`s1-${w.recipeRev}`} w={w} />,
    <StepModel key={`s2-${w.recipeRev}`} w={w} />,
    <StepFitReview key={`s3-${w.recipeRev}`} w={w} />,
    <StepReport key={`s4-${w.recipeRev}`} w={w} />,
  ][w.step];

  return (
    <ToolWindow id={PEAK_WIZARD_WINDOW_ID} title="Peak analyzer" width={420} x={floatingX(420, PEAK_WIZARD_WINDOW_ID)} dockable onClose={close}>
      {/* Roving tablist, AUTOMATIC activation (lib/tabListKeys): switching is
          cheap, and the batch view stays mounted, so arrows select too. */}
      <div role="tablist" aria-label="Peak analyzer mode" style={{ display: "flex", gap: 6, marginBottom: 8 }} onKeyDown={(e) => onTabListKeyDown(e, true)}>
        {(["wizard", "batch"] as const).map((m) => (
          <Button key={m} size="sm" type="button" role="tab" aria-selected={mode === m} tabIndex={mode === m ? 0 : -1} variant={mode === m ? "primary" : "default"} onClick={() => show(m)}>
            {m === "wizard" ? "Wizard" : "Batch"}
          </Button>
        ))}
      </div>
      {batchOpened && (
        <div hidden={mode !== "batch"}>
          <PeakBatchView key={reopenNonce} recipes={w.recipes} current={w.recipe.name} />
        </div>
      )}
      {mode === "batch" ? null : !w.active ? (
        <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
          Select a dataset to analyze.
        </div>
      ) : (
        <>
          <AnalysisRangeSection toolId={PEAK_WIZARD_WINDOW_ID} active={w.active} noun="Peak range" testId="peakwizard-range" narrowedBy={stepWindow(w.recipe.range)}
            xName={w.binding ? columnName(w.active, w.binding.xKey) : undefined}
            dragDisabled={w.binding ? plotXMismatch(w.active, w.binding.xKey, plotX) : undefined} />
          {w.inputLine && <WizardInputLine line={w.inputLine} />}
          {/* Step chips: click to jump (state persists across steps). One
              line (UX-F): an inactive chip shows only its number (shell.css);
              its label stays its accessible name and tooltip. */}
          <div className="qzk-wizard-steps">
            {WIZARD_STEPS.map((label, i) => (
              <button
                key={label}
                className={`qzk-wizard-step${i === w.step ? " qzk-active" : ""}`}
                disabled={chipBlock(i) !== null}
                title={chipBlock(i) ?? label}
                onClick={() => w.setStep(i)}
              >
                <span className="qzk-wizard-num">{i + 1}</span> {label}
              </button>
            ))}
          </div>

          {w.recipes.length > 0 && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8 }}>
              <span className="qzk-field-lbl" style={{ margin: 0 }}>
                Recipe
              </span>
              <Select aria-label="Recipe"
                options={[
                  { value: "", label: "—" },
                  ...w.recipes.map((r) => ({ value: r.name, label: r.name })),
                ]}
                value=""
                onChange={(e) => e.target.value && w.applyRecipe(e.target.value)}
              />
            </div>
          )}

          {/* qzk-peakwizard: the steps' hint lines wrap instead of being cut
              off with an ellipsis in the 420 px window (re-audit #16). */}
          <div className="qzk-peakwizard" style={{ marginTop: 10 }}>{stepBody}</div>
          {w.step === 1 && <PeakWizardByLevel recipe={w.recipe} />}

          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <Button size="sm" disabled={w.step === 0 || fitRunningBlock(w) !== null} title={fitRunningBlock(w) ?? undefined} onClick={w.back}>
              ← Back
            </Button>
            <span style={{ flex: 1 }} />
            {nextBlock && (
              <span className="qzk-ds-meta" role="status" style={{ color: "var(--text-faint)", alignSelf: "center" }}>
                {nextBlock}
              </span>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={w.step === WIZARD_STEPS.length - 1 || nextBlock !== null}
              title={nextBlock ?? undefined}
              onClick={w.next}
            >
              Next →
            </Button>
          </div>
        </>
      )}
    </ToolWindow>
  );
}
