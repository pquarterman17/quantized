import { ANALYSIS_RESULT_VERSION, type AnalysisResult, type AnalysisResultValue } from "./analysisResult";
import { peakTableMatchesData, peakTableXIsDegrees } from "./peakTableFit";
import type { WilliamsonHallResult } from "./reductionTypes";
import type { Dataset } from "./types";
import { williamsonHallPeakTableFingerprint, type WilliamsonHallPeakRow } from "./williamsonHallRecipe";
import { INPUTS_PARAM, recordedInputs } from "./resultInputsRecord";
import {
  williamsonHallInWindow, williamsonHallWindowRefusal, williamsonHallWindowSummary,
  type WilliamsonHallWindow,
} from "./williamsonHallWindow";

export const WILLIAMSON_HALL_BATCH_LIMIT = 25;
export const WILLIAMSON_HALL_BATCH_PEAK_LIMIT = 500;

export interface WilliamsonHallBatchItem {
  datasetId: string;
  datasetName: string;
  /** The peaks FITTED: the included peaks inside the comparison's 2θ window (every included peak with no window). A
   *  release that predates the window reads these as the fitted peaks, which they are. */
  rows: WilliamsonHallPeakRow[];
  /** How many included peaks the worksheet's table held before the window picked from them (absent = no window). */
  loadedPeaks?: number;
  wavelengthA: number;
  peakTableFingerprint: string;
}

export interface WilliamsonHallBatchRecipe {
  items: WilliamsonHallBatchItem[];
  /** The 2θ window every worksheet was fitted through (absent = every included peak of each). Display only: a comparison
   *  is not reopened, and each item's `rows` already hold the peaks inside it, so an older release shows the truth. */
  twoThetaWindow?: WilliamsonHallWindow;
  kFactor: number;
  instrumentalBroadeningDeg: number;
}

export interface WilliamsonHallBatchOutcome {
  item: WilliamsonHallBatchItem;
  source: Dataset;
  output: WilliamsonHallResult;
  warning?: string;
}

export interface WilliamsonHallBatchStatusRow {
  datasetId: string;
  datasetName: string;
  status: string;
  warning: string | null;
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function williamsonHallBatchItem(
  source: Dataset, fallbackWavelengthA: number, window?: WilliamsonHallWindow,
): { item: WilliamsonHallBatchItem | null; issue: string | null; warning: string | null; note?: string | null } {
  const table = source.peakTable;
  if (!table) return { item: null, issue: "No fitted peak table. Fit and publish peaks first.", warning: null };
  if (!peakTableMatchesData(table, source)) {
    return { item: null, issue: "The fitted peak table is out of date. Re-fit and publish peaks first.", warning: null };
  }
  if (!peakTableXIsDegrees(table)) {
    return { item: null, issue: "The fitted peak table must use a 2θ axis in degrees.", warning: null };
  }
  const rows = table.peaks.filter((peak) => !peak.excluded).map((peak) => ({ twoTheta: peak.center, fwhm: peak.fwhm }));
  if (rows.length < 2) return { item: null, issue: "At least two included fitted peaks are required.", warning: null };
  if (rows.some((row) => !finite(row.twoTheta) || row.twoTheta <= 0 || row.twoTheta >= 180 ||
      !finite(row.fwhm) || row.fwhm <= 0)) {
    return { item: null, issue: "Included fitted peaks contain an invalid 2θ or FWHM value.", warning: null };
  }
  if (rows.length > WILLIAMSON_HALL_BATCH_PEAK_LIMIT) {
    return { item: null, issue: `Reduce the included peak table to ${WILLIAMSON_HALL_BATCH_PEAK_LIMIT} peaks or fewer.`, warning: null };
  }
  // The comparison's 2θ window picks from each worksheet's own included peaks; fewer than 2 inside it refuses THIS worksheet by name.
  const fitted = williamsonHallInWindow(rows, window);
  const refusal = williamsonHallWindowRefusal(rows, window);
  if (refusal) return { item: null, issue: refusal, warning: null, note: null };
  const wavelength = table.provenance.wavelengthA;
  const wavelengthA = finite(wavelength) && wavelength > 0 ? wavelength : fallbackWavelengthA;
  if (!finite(wavelengthA) || wavelengthA <= 0) {
    return { item: null, issue: "No valid wavelength is available.", warning: null };
  }
  return {
    item: {
      datasetId: source.id, datasetName: source.name, rows: fitted, ...(window ? { loadedPeaks: rows.length } : {}),
      wavelengthA, peakTableFingerprint: williamsonHallPeakTableFingerprint(table),
    },
    issue: null,
    warning: wavelength === wavelengthA ? null : `No peak-table wavelength; used the shared ${wavelengthA} Å fallback.`,
    note: window ? williamsonHallWindowSummary(fitted.length, rows.length, window) : null,
  };
}
export function williamsonHallBatchResult(
  id: string, recipe: WilliamsonHallBatchRecipe, outcomes: readonly WilliamsonHallBatchOutcome[],
  sourceFingerprint: string, statuses: readonly WilliamsonHallBatchStatusRow[],
  runWarnings: readonly string[], stale = false,
  createdAt = new Date().toISOString(),
): AnalysisResult {
  const byId = new Map(outcomes.map((outcome) => [outcome.item.datasetId, outcome]));
  return {
    version: ANALYSIS_RESULT_VERSION,
    id,
    name: `Williamson–Hall comparison · ${outcomes.length} worksheet${outcomes.length === 1 ? "" : "s"}`,
    producer: { id: "williamson-hall-batch", label: "Williamson–Hall comparison", version: 1 },
    sources: outcomes.map((outcome) => ({ datasetId: outcome.source.id, role: "input" as const })),
    outputs: [],
    sourceFingerprint,
    parameters: { recipe: recipe as unknown as AnalysisResultValue, [INPUTS_PARAM]: recordedInputs(outcomes.map((outcome) => outcome.source), { xKey: undefined }) },
    scalarValues: {
      Analysis: "Williamson–Hall comparison",
      Worksheets: outcomes.length,
      "K factor": recipe.kFactor,
      "Instrumental broadening (°)": recipe.instrumentalBroadeningDeg,
      Interpretation: "Compare crystallite size, microstrain, and fit quality across the selected XRD worksheets.",
    },
    tables: [{
      title: "Crystallite comparison",
      columns: ["Worksheet", "Crystallite size (nm)", "Microstrain", "R²", "Peaks", "Wavelength (Å)", "Status", "Warning"],
      rows: statuses.map((status) => {
        const outcome = byId.get(status.datasetId);
        const item = outcome?.item;
        if (!outcome || !item) return [status.datasetName, null, null, null, null, null, status.status, status.warning];
        const size = finite(outcome.output.grain_size_nm) ? outcome.output.grain_size_nm : null;
        return [item.datasetName, size, outcome.output.microstrain, outcome.output.r2,
          item.rows.length, item.wavelengthA, status.status, outcome.warning ?? status.warning];
      }),
    }],
    warnings: [
      "Williamson–Hall comparisons use unweighted linear fits; saved peak uncertainties are not used.",
      ...runWarnings,
    ],
    createdAt,
    ...(stale ? { stale: true as const } : {}),
  };
}

