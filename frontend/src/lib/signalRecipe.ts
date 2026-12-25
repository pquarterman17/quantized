import {
  sanitizeSpectralRecipe,
  type SpectralAnalysisRecipe,
} from "./spectralWorkbench";
import { analysisData } from "./rowstate";
import { blankOutside, correctionNeed, rangedInput, rangedInputOf, signalRangeParse, SPECTRAL_NEED, type RangedInput, type SignalRange } from "./signalRange";
import type { CorrectionParams, DataStruct, Dataset } from "./types";

/** Which rows of the source a signal recipe reads. Absent = every worksheet row
 *  (manually excluded and Data Filter rows are processed too). "analysis-view" =
 *  the analysis view (both left out), which the form now starts with. What an
 *  absent field means never changes: existing recipes, templates and saved
 *  projects replay unchanged. */
export type SignalInputRows = "analysis-view";

/** The recipe field for the UI choice "Use excluded/filtered rows": on writes
 *  nothing, off (the form's default) writes `inputRows: "analysis-view"`. */
export function inputRowsOption(useAllRows: boolean): { inputRows?: SignalInputRows } {
  return useAllRows ? {} : { inputRows: "analysis-view" };
}

/** The exact input a recipe analyses for `source` (the one place the choice is
 *  applied, so preview, commit, replay and recompute cannot disagree). */
export function signalRecipeInputData(recipe: { inputRows?: SignalInputRows; fitRange?: SignalRange }, source: Dataset): DataStruct {
  if (recipe.fitRange) return signalRecipeRanged(recipe as SignalAnalysisRecipe, source).input;
  if (recipe.inputRows !== "analysis-view") return source.data;
  const view = analysisData(source) ?? source.data;
  if (view.time.length === 0 && source.data.time.length > 0) {
    throw new Error(`no rows of "${source.name}" remain after excluded and filtered-out rows are left out`);
  }
  return view;
}

/** The subset a recipe's recorded range keeps of `source`'s analysis view (the whole view when none is recorded;
 *  a range set always reads the view). Throws the refusal when the range no longer fits: never the whole data. */
export function signalRecipeRanged(recipe: SignalAnalysisRecipe, source: Dataset): RangedInput {
  const need = recipe.kind === "spectral" ? SPECTRAL_NEED
    : correctionNeed(recipe.operation, recipe.params.smoothWindow, recipe.params.detrendOrder);
  // A two-source recipe holds one window PER sheet: this one is the first sheet's (the second's: lib/spectralSecondaryWindow).
  if (recipe.kind === "spectral" && recipe.secondarySource) return rangedInputOf("First worksheet", source, recipe.fitRange, need);
  return rangedInput(source, recipe.fitRange, need, "signal range");
}

/** Run a correction-backed recipe: `apply` gets the subset (the analysis view when no range), and a recorded range's
 *  output is written on the view's rows, blank outside. `raw` is the input the output rows align with. */
export async function runCorrectionRecipe(
  recipe: SignalCorrectionRecipe,
  source: Dataset,
  apply: (input: DataStruct) => Promise<DataStruct>,
): Promise<{ raw: DataStruct; data: DataStruct }> {
  if (!recipe.fitRange) {
    const raw = signalRecipeInputData(recipe, source);
    return { raw, data: await apply(raw) };
  }
  const ranged = signalRecipeRanged(recipe, source);
  return { raw: ranged.base, data: blankOutside(ranged, await apply(ranged.input)) };
}

export interface SignalChannelRef {
  index: number;
  label: string;
  unit: string;
}

/** Versioned recipe for correction-backed Signal Processing operations. */
export interface SignalCorrectionRecipe {
  kind: "signal-correction";
  version: 1;
  operation: string;
  channels: SignalChannelRef[];
  /** X-axis unit at recording time. New recipes always include it. */
  xUnit: string;
  params: CorrectionParams;
  inputRows?: SignalInputRows;
  /** The subset range the transform ran on (absent = the whole data); the output is blank outside it. */
  fitRange?: SignalRange;
}

export type SignalAnalysisRecipe = SignalCorrectionRecipe | SpectralAnalysisRecipe;

export interface SignalTransformParams {
  op: "signal";
  recipe: SignalAnalysisRecipe;
}

export interface SignalBindOptions {
  /** Only a Recipe Library working copy conformed to the recorded layout may
   * use positions when its deliberately renamed columns no longer match. */
  allowPositionFallback?: boolean;
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function finiteIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

const CORRECTION_OPERATIONS = new Set([
  "Smooth",
  "Normalize to 0–1",
  "Normalize peak to 1",
  "Z-score",
  "Normalize area to 1",
  "Normalize to reference",
  "Detrend",
  "First derivative",
  "Second derivative",
  "Cumulative integral",
  "Logarithmic derivative",
]);

const OPERATION_PARAMS: Record<string, Readonly<Record<string, unknown>>> = {
  "Normalize to 0–1": { normMethod: "Range [0,1]" },
  "Normalize peak to 1": { normMethod: "Peak (max=1)" },
  "Z-score": { normMethod: "Z-score" },
  "Normalize area to 1": { normMethod: "Area (integral=1)" },
  "First derivative": { derivativeMode: "dY/dX" },
  "Second derivative": { derivativeMode: "d²Y/dX²" },
  "Cumulative integral": { derivativeMode: "∫Y dx" },
  "Logarithmic derivative": { derivativeMode: "dlog/dlog" },
};

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sanitizeCorrectionParams(
  raw: Record<string, unknown>,
  operation: string,
  channelIndices: number[],
): CorrectionParams | null {
  const result: CorrectionParams = { signalChannels: channelIndices };
  const allowed = new Set(["signalChannels"]);
  const min = raw.xTrimMin;
  const max = raw.xTrimMax;
  if (min !== undefined || max !== undefined) {
    if (!finiteNumber(min) || !finiteNumber(max) || min >= max) return null;
    result.xTrimMin = min;
    result.xTrimMax = max;
    allowed.add("xTrimMin");
    allowed.add("xTrimMax");
  }
  if (raw.dropYUncertainty !== undefined) {
    if (raw.dropYUncertainty !== true) return null;
    result.dropYUncertainty = true;
    allowed.add("dropYUncertainty");
  }
  if (operation === "Smooth") {
    const window = raw.smoothWindow;
    const method = raw.smoothMethod;
    const order = raw.smoothPolyOrder;
    if (raw.smoothEnabled !== true || !Number.isInteger(window) || (window as number) < 1 ||
        !["moving", "gaussian", "savitzky-golay", "savgol"].includes(String(method)) ||
        (order !== undefined && (!Number.isInteger(order) || (order as number) < 0))) return null;
    Object.assign(result, {
      smoothEnabled: true,
      smoothWindow: window as number,
      smoothMethod: method as string,
      ...(order === undefined ? {} : { smoothPolyOrder: order as number }),
    });
    ["smoothEnabled", "smoothWindow", "smoothMethod", "smoothPolyOrder"].forEach((key) => allowed.add(key));
  } else if (operation === "Normalize to reference") {
    const value = raw.normReferenceValue;
    const lower = raw.normReferenceMin;
    const upper = raw.normReferenceMax;
    const byValue = finiteNumber(value) && value !== 0 && lower === undefined && upper === undefined;
    const byRange = value === undefined && finiteNumber(lower) && finiteNumber(upper) && lower < upper;
    if (raw.normMethod !== "Reference" || (!byValue && !byRange)) return null;
    Object.assign(result, {
      normMethod: "Reference",
      ...(byValue ? { normReferenceValue: value } : {
        normReferenceMin: lower as number,
        normReferenceMax: upper as number,
      }),
    });
    ["normMethod", "normReferenceValue", "normReferenceMin", "normReferenceMax"].forEach((key) => allowed.add(key));
  } else if (operation === "Detrend") {
    const order = raw.detrendOrder;
    if (!Number.isInteger(order) || (order as number) < 0 || (order as number) > 5) return null;
    result.detrendOrder = order as number;
    allowed.add("detrendOrder");
  } else {
    const expected = OPERATION_PARAMS[operation];
    if (!expected) return null;
    for (const [key, value] of Object.entries(expected)) {
      if (raw[key] !== value) return null;
      Object.assign(result, { [key]: value });
      allowed.add(key);
    }
  }
  return Object.keys(raw).every((key) => allowed.has(key)) ? result : null;
}

export function sanitizeCorrectionRecipe(value: unknown): SignalCorrectionRecipe | undefined {
  const raw = object(value);
  if (!raw || raw.kind !== "signal-correction" || raw.version !== 1) return undefined;
  if (typeof raw.operation !== "string" || !CORRECTION_OPERATIONS.has(raw.operation)) return undefined;
  if (typeof raw.xUnit !== "string") return undefined;
  if (!Array.isArray(raw.channels) || raw.channels.length === 0) return undefined;
  const channels = raw.channels.flatMap((value): SignalChannelRef[] => {
    const channel = object(value);
    return channel && finiteIndex(channel.index) && typeof channel.label === "string" && typeof channel.unit === "string"
      ? [{ index: channel.index, label: channel.label, unit: channel.unit }]
      : [];
  });
  if (channels.length !== raw.channels.length) return undefined;
  if (new Set(channels.map((channel) => channel.index)).size !== channels.length) return undefined;
  const params = object(raw.params);
  if (!params) return undefined;
  const signalChannels = params.signalChannels;
  if (!Array.isArray(signalChannels) || signalChannels.length !== channels.length ||
      !signalChannels.every((value, index) => value === channels[index].index)) return undefined;
  const safeParams = sanitizeCorrectionParams(params, raw.operation, channels.map((channel) => channel.index));
  if (!safeParams) return undefined;
  let fitRange: SignalRange | undefined;
  try { fitRange = signalRangeParse(raw.fitRange); } catch { return undefined; } // a malformed range rejects the recipe
  if (fitRange && (safeParams.xTrimMin !== undefined)) return undefined; // two ranges on one transform: refused
  return {
    kind: "signal-correction",
    version: 1,
    operation: raw.operation,
    channels,
    xUnit: raw.xUnit.trim(),
    params: safeParams,
    ...(raw.inputRows === "analysis-view" || fitRange ? { inputRows: "analysis-view" as const } : {}),
    ...(fitRange ? { fitRange } : {}),
  };
}

export function sanitizeSignalAnalysisRecipe(value: unknown): SignalAnalysisRecipe | undefined {
  return sanitizeCorrectionRecipe(value) ?? sanitizeSpectralRecipe(value);
}

/** Validate the user-editable transform payload before replay. */
export function signalTransformParamsOf(raw: Record<string, unknown>): SignalTransformParams {
  const recipe = sanitizeSignalAnalysisRecipe(raw.recipe);
  if (!recipe) throw new Error('transform "signal" has a malformed or unsupported recipe');
  return { op: "signal", recipe };
}

export function signalRecipeChannels(recipe: SignalAnalysisRecipe): readonly SignalChannelRef[] {
  return recipe.channels.map((channel) => ({
    index: channel.index,
    label: channel.label,
    unit: channel.unit ?? "",
  }));
}

/** The X window a recipe analyses, or undefined for the full worksheet. */
export function signalRecipeXRange(recipe: SignalAnalysisRecipe): [number, number] | undefined {
  const [min, max] = recipe.kind === "spectral"
    ? [recipe.xMin, recipe.xMax]
    : [recipe.params.xTrimMin, recipe.params.xTrimMax];
  return min !== undefined && max !== undefined ? [min, max] : undefined;
}

/** Corrections whose numeric meaning depends on the X scale/unit. */
export function correctionNeedsXUnit(recipe: SignalCorrectionRecipe): boolean {
  return recipe.params.xTrimMin !== undefined ||
    recipe.operation === "Normalize area to 1" ||
    (recipe.operation === "Normalize to reference" && recipe.params.normReferenceMin !== undefined) ||
    recipe.operation === "Detrend" ||
    recipe.operation === "First derivative" ||
    recipe.operation === "Second derivative" ||
    recipe.operation === "Cumulative integral" ||
    recipe.operation === "Logarithmic derivative";
}

export function signalRecipeNeedsXUnit(recipe: SignalAnalysisRecipe): boolean {
  return recipe.kind === "spectral" || correctionNeedsXUnit(recipe);
}

export function dataXUnit(data: DataStruct): string {
  for (const key of ["xUnit", "x_column_unit", "xColumnUnit"]) {
    const raw = data.metadata?.[key];
    if (typeof raw === "string" && raw.trim()) return raw.trim();
  }
  return "";
}

/** Resolve a transform recipe against its current input. Ordinary replay is
 * label-only. Position fallback is reserved for an explicitly conformed
 * Recipe Library working copy. */
/** Two spellings of one derived unit: `emu/g*Oe` (recorded before units were ordered) and `emu*Oe/g`, each read left to right. */
function sameUnit(a: string, b: string): boolean {
  const parts = (u: string): string => {
    const over: string[] = [], under: string[] = [];
    let down = false;
    for (const t of u.split(/([*/])/)) {
      if (t === "*" || t === "/") down = t === "/";
      else if (t.trim()) (down ? under : over).push(t.trim());
    }
    return `${over.sort().join("*")}|${under.sort().join("*")}`;
  };
  return a === b || (!/[()[\]^ ]/.test(a + b) && parts(a) === parts(b));
}

export function bindSignalRecipe(
  recipe: SignalAnalysisRecipe,
  data: DataStruct,
  options: SignalBindOptions = {},
): SignalAnalysisRecipe {
  const channels = signalRecipeChannels(recipe).map((channel) => {
    const matches = data.labels.flatMap((label, index) => label === channel.label ? [index] : []);
    const index = matches.length === 1
      ? matches[0]
      : matches.length === 0 && options.allowPositionFallback && channel.index < data.labels.length
        ? channel.index
        : -1;
    if (index < 0) throw new Error(`signal column "${channel.label}" changed or is ambiguous`);
    const expected = channel.unit.trim();
    const actual = (data.units[index] ?? "").trim();
    if (expected && !sameUnit(actual, expected)) {
      throw new Error(`signal column "${channel.label}" changed units from ${expected} to ${actual || "unknown"}`);
    }
    return { index, label: data.labels[index], unit: actual };
  });
  const expectedX = recipe.xUnit?.trim();
  if (signalRecipeNeedsXUnit(recipe) && expectedX !== undefined) {
    const actualX = dataXUnit(data);
    if (actualX !== expectedX) {
      throw new Error(`signal X axis changed units from ${expectedX || "unknown"} to ${actualX || "unknown"}`);
    }
  }
  if (recipe.kind === "spectral") return { ...recipe, channels };
  return {
    ...recipe,
    channels,
    params: { ...recipe.params, signalChannels: channels.map((channel) => channel.index) },
  };
}

export function signalRecipeLabel(recipe: SignalAnalysisRecipe): string {
  if (recipe.kind === "spectral") {
    return {
      fft: "Frequency spectrum",
      filter: "Frequency filter",
      correlation: "Cross-correlation",
    }[recipe.operation];
  }
  return recipe.operation;
}
