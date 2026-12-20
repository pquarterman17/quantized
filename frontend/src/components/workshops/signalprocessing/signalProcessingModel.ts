import type { CorrectionParams, DataStruct, Dataset } from "../../../lib/types";
import type { SignalCorrectionRecipe } from "../../../lib/signalTransform";
import { analysisData } from "../../../lib/rowstate";
import { dataXUnit, inputRowsOption } from "../../../lib/signalRecipe";
import type { SignalRange } from "../../../lib/signalRange";
import type { SpectralOperation } from "../../../lib/spectralWorkbench";

export type CorrectionOperation =
  | "smooth"
  | "normalize-range"
  | "normalize-peak"
  | "normalize-zscore"
  | "normalize-area"
  | "normalize-reference"
  | "detrend"
  | "derivative-first"
  | "derivative-second"
  | "integral"
  | "log-derivative";
export type SignalOperation = CorrectionOperation | SpectralOperation;

export interface SignalSettings {
  operation: SignalOperation;
  smoothMethod: "moving" | "gaussian" | "savitzky-golay";
  smoothWindow: number;
  smoothPolyOrder: number;
  referenceMode: "value" | "range";
  referenceValue: string;
  referenceMin: string;
  referenceMax: string;
  detrendOrder: number;
  useRange: boolean;
  xMin: string;
  xMax: string;
  /** Worksheet audit #9: blank the bound Y errors of the output instead of
   *  propagating them (required for a nonlinear operation). */
  dropUncertainty: boolean;
  /** "Use excluded/filtered rows" (default OFF, as in every other analysis tool:
   *  a point the user excluded must not reach a derivative or a smooth unasked).
   *  On = the full worksheet. Single run only: the batch and By paths always use
   *  their own row policy. Saved recipes and presets keep the choice they hold. */
  useAllRows: boolean;
}

export const DEFAULT_SIGNAL_SETTINGS: SignalSettings = {
  operation: "smooth",
  smoothMethod: "savitzky-golay",
  smoothWindow: 5,
  smoothPolyOrder: 2,
  referenceMode: "value",
  referenceValue: "1",
  referenceMin: "",
  referenceMax: "",
  detrendOrder: 1,
  useRange: false,
  xMin: "",
  xMax: "",
  dropUncertainty: false,
  useAllRows: false,
};

/** The recipe carrying the row choice (written when excluded and filtered rows are left out; absent = every row). */
export function withInputRows<T extends { inputRows?: "analysis-view"; fitRange?: SignalRange }>(recipe: T, useAllRows: boolean, range?: SignalRange): T {
  return { ...recipe, ...inputRowsOption(useAllRows && !range), ...(range ? { fitRange: range } : {}) };
}

/** The rows a single run analyses for `dataset` under the row choice. */
export function signalInputData(dataset: Dataset, useAllRows: boolean): DataStruct {
  return useAllRows ? dataset.data : analysisData(dataset) ?? dataset.data; // may be empty: the panel says so
}

export function enteredFinite(value: string): boolean {
  return value.trim() !== "" && Number.isFinite(Number(value));
}

export function measuredChannels(dataset: Dataset): number[] {
  const categorical = new Set(Object.keys(dataset.data.cat_levels ?? {}).map(Number));
  const errors = new Set((dataset.errorRoles ?? []).map((binding) => binding.channel));
  return dataset.data.labels
    .map((_, index) => index)
    .filter((index) => !categorical.has(index) && !errors.has(index));
}

export function settingsToParams(
  settings: SignalSettings,
  channels: number[],
): CorrectionParams {
  const params: CorrectionParams = {
    signalChannels: channels,
    ...(settings.useRange ? { xTrimMin: Number(settings.xMin), xTrimMax: Number(settings.xMax) } : {}),
    ...(settings.dropUncertainty ? { dropYUncertainty: true } : {}),
  };
  switch (settings.operation) {
    case "smooth":
      return {
        ...params,
        smoothEnabled: true,
        smoothMethod: settings.smoothMethod,
        smoothWindow: settings.smoothWindow,
        smoothPolyOrder: settings.smoothPolyOrder,
      };
    case "normalize-range":
      return { ...params, normMethod: "Range [0,1]" };
    case "normalize-peak":
      return { ...params, normMethod: "Peak (max=1)" };
    case "normalize-zscore":
      return { ...params, normMethod: "Z-score" };
    case "normalize-area":
      return { ...params, normMethod: "Area (integral=1)" };
    case "normalize-reference":
      return {
        ...params,
        normMethod: "Reference",
        ...(settings.referenceMode === "value"
          ? { normReferenceValue: Number(settings.referenceValue) }
          : {
              normReferenceMin: Number(settings.referenceMin),
              normReferenceMax: Number(settings.referenceMax),
            }),
      };
    case "detrend":
      return { ...params, detrendOrder: settings.detrendOrder };
    case "derivative-first":
      return { ...params, derivativeMode: "dY/dX" };
    case "derivative-second":
      return { ...params, derivativeMode: "d²Y/dX²" };
    case "integral":
      return { ...params, derivativeMode: "∫Y dx" };
    case "log-derivative":
      return { ...params, derivativeMode: "dlog/dlog" };
    case "fft":
    case "filter":
    case "correlation":
      throw new Error("spectral operations use a spectral recipe");
  }
}

export function buildCorrectionRecipe(
  settings: SignalSettings,
  channels: number[],
  dataset: Dataset,
): SignalCorrectionRecipe {
  if (isSpectralOperation(settings.operation)) {
    throw new Error("spectral operations use a spectral recipe");
  }
  return {
    kind: "signal-correction",
    version: 1,
    operation: operationLabel(settings.operation),
    xUnit: dataXUnit(dataset.data),
    channels: channels.map((index) => ({
      index,
      label: dataset.data.labels[index],
      unit: dataset.data.units[index] ?? "",
    })),
    params: settingsToParams(settings, channels),
  };
}

export function isSpectralOperation(operation: SignalOperation): operation is SpectralOperation {
  return operation === "fft" || operation === "filter" || operation === "correlation";
}

export function operationLabel(operation: SignalOperation): string {
  return {
    smooth: "Smooth",
    "normalize-range": "Normalize to 0–1",
    "normalize-peak": "Normalize peak to 1",
    "normalize-zscore": "Z-score",
    "normalize-area": "Normalize area to 1",
    "normalize-reference": "Normalize to reference",
    detrend: "Detrend",
    "derivative-first": "First derivative",
    "derivative-second": "Second derivative",
    integral: "Cumulative integral",
    "log-derivative": "Logarithmic derivative",
    fft: "Frequency spectrum",
    filter: "Frequency filter",
    correlation: "Cross-correlation",
  }[operation];
}

export function selectedBoundErrorTargets(dataset: Dataset, channels: number[]): number[] {
  const chosen = new Set(channels);
  return [...new Set(
    (dataset.errorRoles ?? [])
      .filter((binding) => binding.axis === "y" && chosen.has(binding.target))
      .map((binding) => binding.target),
  )];
}

export function channelsWithoutFiniteValues(dataset: Dataset["data"], channels: number[]): number[] {
  return channels.filter((channel) => !dataset.values.some((row) => Number.isFinite(row[channel])));
}

/** The linear operations whose bound Y uncertainty the backend propagates
 *  (worksheet audit #9). Normalizations only scale it. */
export function propagatesBoundErrors(operation: CorrectionOperation): boolean {
  return operation !== "detrend" && operation !== "log-derivative";
}

/** Operations that only SCALE the uncertainty (exact, whatever its
 *  correlations): the normalizations. */
function scalesBoundErrors(operation: CorrectionOperation): boolean {
  return operation.startsWith("normalize");
}

/** Labels of the selected channels' bound Y-error columns that an earlier
 *  smoothing / derivative / integral already produced (the backend marks them
 *  in `metadata.correlated_y_errors`, calc/corrections_errors.py): only the
 *  diagonal of their covariance is known, so they cannot go through another
 *  such step as if independent. */
export function correlatedBoundErrors(dataset: Dataset, channels: number[]): string[] {
  const marked = dataset.data.metadata?.correlated_y_errors;
  if (!Array.isArray(marked)) return [];
  const chosen = new Set(channels);
  return [...new Set(
    (dataset.errorRoles ?? [])
      .filter((binding) => binding.axis === "y" && chosen.has(binding.target))
      .map((binding) => dataset.data.labels[binding.channel])
      .filter((label) => marked.includes(label)),
  )];
}

/** Why a bound Y uncertainty blocks this operation ("" = it does not). */
export function boundErrorBlock(operation: CorrectionOperation, boundCount: number, drop: boolean, correlated: string[] = []): string {
  if (!boundCount || drop) return "";
  if (correlated.length && propagatesBoundErrors(operation) && !scalesBoundErrors(operation)) {
    return `The uncertainty in ${correlated.join(", ")} came out of an earlier smoothing, derivative or integral, so neighbouring points are correlated and it can't be propagated again as if independent. Tick "Drop uncertainty for this output", or apply both steps in one pass from the original data (Corrections).`;
  }
  if (propagatesBoundErrors(operation)) return "";
  return `${operationLabel(operation)} can't propagate the bound Y uncertainty. Tick "Drop uncertainty for this output" or unassign the error column.`;
}
