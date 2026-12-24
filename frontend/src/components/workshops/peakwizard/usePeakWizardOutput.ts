// Step ⑤ of the Peak Wizard: the integrate-only path (#32) and landing the
// result as a #36 report. Extracted from usePeakWizard.ts verbatim apart from
// the engine switch (audit P2.4 slice 2) — that file sat at 490 lines against
// the 500-line ceiling and wiring the model engine in had to be funded by a
// split, the same move usePeakBaseline.ts made for P3.5.
//
// Which fit feeds step ⑤ is the ACTIVE engine's: the mixed-shape model result
// (reported through the `peak_model_fit` emitter, which carries each peak's
// shape and every standard error) or the classic multifit (`multipeak_fit`).
// The report is one durable output; this path never writes the Peaks
// workshop's durable peak table. That is step ④'s separate "Publish to peak
// table" action (useModelFit.ts + ./modelFitPeakTable, audit P2.1).

import { useCallback, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import type { PeakModelFitResponse } from "../../../lib/api/peaks";
import { peaksIntegrate, reportEmit, type IntegratedPeak } from "../../../lib/api";
import { regionsFromPeaks, type PeakRecipe } from "../../../lib/peakwizard";
import type { Dataset, MultiFitResult } from "../../../lib/types";
import { addReportWithProvenance } from "../../../store/addReportWithProvenance";
import { directionField } from "../../../lib/peakDirection";
import { toast } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { peakReportUnits } from "../peaks/peakReport";
import { useLatestRun } from "../workbench/useLatestRun";

export type IntegrateResult = { peaks: IntegratedPeak[]; total_area: number } | null;

interface Inputs {
  active: Dataset | null;
  segment: { x: number[]; gapCount: number; sourceCount: number } | null;
  workingY: number[] | null;
  /** The active engine's fitted peaks (null = none fitted yet). */
  fitted: { center: number; fwhm: number }[] | null;
  candidates: { center: number; fwhm: number; included: boolean }[];
  classicResult: MultiFitResult | null;
  modelResult: PeakModelFitResponse | null;
  report: PeakRecipe["report"];
  integrateResult: IntegrateResult;
  setIntegrateResult: (r: IntegrateResult) => void;
  /** Non-null: integrate and report refuse, showing this reason. */
  blocked: string | null;
  /** "down": the peaks are dips (negative area and height). */
  direction?: "up" | "down";
  setBusy: (b: boolean) => void;
  setError: (e: string | null) => void;
}

/** The model fit's peaks as integration seeds (finite centre and FWHM only). */
export function modelPeaksForIntegrate(res: PeakModelFitResponse): { center: number; fwhm: number }[] {
  return res.peaks.flatMap((p) =>
    p.center !== null && p.fwhm !== null ? [{ center: p.center, fwhm: p.fwhm }] : []);
}

export function usePeakWizardOutput(inp: Inputs) {
  const { active, segment, workingY, fitted, candidates, classicResult, modelResult, report } = inp;
  const { integrateResult, setIntegrateResult, blocked, direction, setBusy, setError } = inp;
  const plotView = useApp(useShallow((s) => ({ xKey: s.xKey, yKeys: s.yKeys, seriesOrder: s.seriesOrder })));
  const [reportBusy, setReportBusy] = useState(false);

  // ⑤ Integrate-only path (#32): regions from the best peak positions we have.
  const beginIntegrate = useLatestRun(active?.id);
  const runIntegrate = useCallback(async () => {
    if (!segment || !workingY) return;
    if (blocked) {
      setError(blocked);
      return;
    }
    const source = fitted?.length ? fitted : candidates.filter((c) => c.included);
    if (source.length === 0) {
      setError("no peaks to integrate — find or fit peaks first");
      return;
    }
    const current = beginIntegrate();
    setBusy(true);
    setError(null);
    try {
      if (segment.x.length === 0) throw new Error("no finite X/Y pairs are available to integrate");
      if (segment.gapCount > 0) {
        toast(`${segment.gapCount} of ${segment.sourceCount} rows are gaps; they were excluded from integration.`);
      }
      const regions = regionsFromPeaks(
        source.map((p) => ({ center: p.center, fwhm: p.fwhm })),
        report.regionWidth,
        segment.x[0],
        segment.x[segment.x.length - 1],
      );
      const res = await peaksIntegrate({
        x: segment.x, y: workingY, regions,
        ...(report.integrateBaseline ? { baseline: report.integrateBaseline } : {}),
        ...directionField(direction ?? "up"),
      });
      if (current()) setIntegrateResult({ peaks: res.peaks, total_area: res.total_area });
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : "integration failed");
    } finally {
      setBusy(false);
    }
  }, [segment, workingY, fitted, candidates, report.regionWidth, report.integrateBaseline, blocked, direction, setIntegrateResult, setBusy, setError, beginIntegrate]);

  // ⑤ Land the result as a #36 report (fit table or integration table).
  const toReport = useCallback(async () => {
    if (!active) return;
    if (blocked && report.mode === "fit") {
      setError(blocked);
      return;
    }
    setReportBusy(true);
    try {
      const refs = [{ kind: "dataset", id: active.id, name: active.name }];
      // The fitted axes' units head the report's value columns.
      const units = peakReportUnits(active, active.peakTable, plotView);
      const title = `Peak analysis — ${active.name}`;
      if (report.mode === "integrate" && integrateResult) {
        const { report: sheet } = await reportEmit({
          kind: "integrate",
          result: { ...(integrateResult as unknown as Record<string, unknown>), ...units },
          title: `Peak integration — ${active.name}`,
          source_refs: refs,
        });
        addReportWithProvenance(`Peak integration — ${active.name}`, sheet, active.id);
      } else if (modelResult) {
        // The curves are plot data, not report content — the emitter ignores
        // them, so they are not shipped.
        const { curves: _curves, ...rest } = modelResult;
        const { report: sheet } = await reportEmit({
          kind: "peak_model_fit", result: { ...(rest as unknown as Record<string, unknown>), ...units },
          title, source_refs: refs,
        });
        addReportWithProvenance(title, sheet, active.id);
      } else if (classicResult) {
        const { report: sheet } = await reportEmit({
          kind: "multipeak_fit",
          result: { ...(classicResult as unknown as Record<string, unknown>), ...units },
          title,
          source_refs: refs,
        });
        addReportWithProvenance(title, sheet, active.id);
      }
    } catch (e) {
      toast(`could not add to report — ${e instanceof Error ? e.message : "unknown error"}`, "danger");
    } finally {
      setReportBusy(false);
    }
  }, [active, blocked, report.mode, integrateResult, modelResult, classicResult, setError, plotView]);

  return { runIntegrate, reportBusy, toReport };
}
