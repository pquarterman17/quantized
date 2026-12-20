import { useCallback } from "react";

import { findPeaks, fitPeak } from "../../../lib/api/peaks";
import { directionField } from "../../../lib/peakDirection";
import { fitWindows } from "../../../lib/peakFitReview";
import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";
import AnalysisBatchControls, { type AnalysisBatchOutcome } from "../analysisselection/AnalysisBatchControls";
import { peakInputs } from "./peakInputs";
import type { PeakFindParams } from "./peakFindParams";
import { findFieldsFor } from "./peakFindBody";
import { finiteOrNull } from "./finiteOrNull";

/** The shape the batch fits the strongest peak with: one for every sheet, so the widths of a series compare. */
const FIT_MODEL = "Lorentzian";

export default function PeakBatchSection({ params }: { params: PeakFindParams }) {
  const runItem = useCallback(async (dataset: Dataset, selection: AnalysisSelectionItem): Promise<AnalysisBatchOutcome> => {
    const inputs = peakInputs(dataset, selection.xKey, selection.yKeys, null, selection);
    if (inputs.refusal) throw new Error(inputs.refusal);
    if (!inputs.x.length) throw new Error("No finite X/Y pairs are available to analyze.");
    const xrdDefaults = dataset.data.metadata.technique === "xrd.powder" ? { strict_prominence: true } : {};
    // The direction is this dataset's own: its Y column decides (a transmittance is searched for dips).
    const { fields, choice } = findFieldsFor(params, dataset.data, inputs.yKeyUsed);
    const response = await findPeaks({ x: inputs.x, y: inputs.y, ...(fields.direction ? {} : xrdDefaults), ...fields });
    const strongest = response.peaks.reduce<typeof response.peaks[number] | null>(
      (best, peak) => !best || peak.prominence > best.prominence ? peak : best,
      null,
    );
    const warnings: string[] = [];
    if (inputs.gapCount) warnings.push(`${inputs.gapCount} gap rows were omitted.`);
    // The width a series is compared on: the strongest peak fitted on its own, inside its own window (the half-height width above is a
    // detector's estimate and reads 10 to 15 % off a fitted one). A fit that does not hold leaves the cell empty and says why.
    let fitted: number | null = null;
    if (strongest) {
      const [lo, hi] = fitWindows([strongest])[0];
      try {
        const fit = await fitPeak({
          x: inputs.x, y: inputs.y, x_lo: lo, x_hi: hi, seed_center: strongest.center, seed_fwhm: finiteOrNull(strongest.fwhm) ?? undefined,
          model: FIT_MODEL, bounded: true, sloped: true, ...directionField(choice.direction),
        });
        if (fit.success) fitted = finiteOrNull(fit.fwhm);
        else warnings.push(`The strongest peak's ${FIT_MODEL} fit did not hold (${fit.reason || "no reason given"}), so no fitted width is listed.`);
      } catch (error) {
        warnings.push(`The strongest peak could not be fitted: ${error instanceof Error ? error.message : "the fit failed"}.`);
      }
    }
    return {
      values: [response.peaks.length, strongest?.center ?? null, finiteOrNull(strongest?.fwhm), fitted, strongest?.localSNR ?? null],
      warnings,
    };
  }, [params]);

  return <AnalysisBatchControls
    toolId="peaks"
    label="Peak detection"
    summaryColumns={["Peaks", "Strongest center", "Strongest FWHM (estimate)", `Strongest FWHM (${FIT_MODEL} fit)`, "Strongest SNR"]}
    runItem={runItem}
    settingsKey={JSON.stringify(params)}
  />;
}
