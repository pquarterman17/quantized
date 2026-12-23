// Signal filters and Reduce XY as ONE recordable transform (gap audit 4, G6/G7).
// The `sigop` op of lib/transformRun: median / despike / LOWESS / convolve /
// deconvolve / Hilbert / inverse FFT keep the rows (or, for the FFT, make a new
// axis); reduce-bin / reduce-duplicates / reduce-nth make a SMALLER dataset.
// The maths is backend (calc/signal_ops.py) -- this module is the params, their
// validation for replay, the request, and the ONE compute that the workshops'
// live previews and the commit/replay path all call.
//
// The source is the dataset's ANALYSIS rows (exclusions/filters pruned), as for
// resample. Rows are never sorted: the filters work in row order and Reduce
// refuses an X that reverses direction (calc/reduce_xy.py explains why).
// Lazy: only the workshops and the transform runner import it.

import type { SigopResult } from "./api/sigop";
import { sigopOf } from "./api/sigopByHandle";
import { blanksToNaN } from "./blankCells";
import type { XWindow } from "./resultInputsRecord";
import type { TransformWarning } from "./transformWarnings";
import { ROW_KEEPING_SIGOP, SPECTRAL_NEED, blankOutside, rangedInput, sameRows, signalRangeParse, type SignalRange } from "./signalRange";
import type { DataStruct, Dataset } from "./types";
import { EXTENSION } from "./nameTail";

export type SigopMethod =
  | "median" | "despike" | "lowess" | "convolve" | "deconvolve" | "hilbert" | "ifft"
  | "reduce-bin" | "reduce-duplicates" | "reduce-nth"
  | "unwrap" | "percentile" | "binomial" | "envelope-extrema" | "coherence" | "decimate-aa" | "zoom-fft"
  | "cwt" | "dwt" | "wavelet-reconstruct" | "wavelet-smooth" | "wavelet-denoise";
export type SigopArgs = Record<string, number | string | boolean>;

export const SIGOP_METHODS: readonly SigopMethod[] = [
  "median", "despike", "lowess", "convolve", "deconvolve", "hilbert", "ifft",
  "reduce-bin", "reduce-duplicates", "reduce-nth",
  "unwrap", "percentile", "binomial", "envelope-extrema", "coherence", "decimate-aa", "zoom-fft",
  "cwt", "dwt", "wavelet-reconstruct", "wavelet-smooth", "wavelet-denoise",
];

export interface SigopParams {
  op: "sigop";
  method: SigopMethod;
  /** Source channels the operation reads (ignored by `reduce-nth`, which keeps every column). */
  channels: number[];
  args: SigopArgs;
  /** X unit the range / width were recorded in (recipes only): replay refuses a different unit. */
  xUnit?: string;
  /** The subset range the operation ran on (absent = every analysis row). Gated: v0.45.0 drops it (workspaceRecipeCompat). */
  fitRange?: SignalRange;
}

export interface SigopComputed {
  data: DataStruct;
  name: string;
  warnings: TransformWarning[];
  flagged: Record<string, number[]>;
  rowsIn: number;
  rowsOut: number;
}

const stem = (name: string): string => name.replace(EXTENSION, "");

export const SIGOP_NAMES: Record<SigopMethod, string> = {
  median: "median filter",
  despike: "despiked",
  lowess: "LOWESS",
  convolve: "convolved",
  deconvolve: "deconvolved",
  hilbert: "Hilbert",
  ifft: "inverse FFT",
  "reduce-bin": "binned",
  "reduce-duplicates": "duplicates averaged",
  "reduce-nth": "every Nth row",
  unwrap: "phase unwrapped",
  percentile: "percentile filter",
  binomial: "binomial smoothed",
  "envelope-extrema": "extrema envelope",
  coherence: "coherence",
  "decimate-aa": "decimated (anti-alias)",
  "zoom-fft": "Zoom FFT",
  cwt: "continuous wavelet",
  dwt: "wavelet coefficients",
  "wavelet-reconstruct": "wavelet reconstruction",
  "wavelet-smooth": "wavelet smoothed",
  "wavelet-denoise": "wavelet denoised",
};

export function sigopLabel(p: SigopParams, primaryName: string): string {
  return `${SIGOP_NAMES[p.method][0].toUpperCase()}${SIGOP_NAMES[p.method].slice(1)} · ${primaryName}`;
}

export function sigopOutputName(p: SigopParams, primaryName: string): string {
  return `${stem(primaryName)} (${SIGOP_NAMES[p.method]})`;
}

/** The inclusive X window a filter ran on (`args.xMin` / `args.xMax`), or undefined
 *  for the whole worksheet: what the committed result records as its inputs' range. */
export function sigopXWindow(p: SigopParams): XWindow | undefined {
  return xWindowOf(p.args.xMin, p.args.xMax);
}

/** `[min, max]` from two optional bounds (non-numbers are open ends); undefined when both are open. */
export function xWindowOf(xMin: unknown, xMax: unknown): XWindow | undefined {
  const end = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return end(xMin) === null && end(xMax) === null ? undefined : [end(xMin), end(xMax)];
}

/** Resolve a request/preview: `source` is the dataset's analysis rows. */
export async function computeSigop(
  p: SigopParams,
  source: { name: string; data: DataStruct },
  opts: { signal?: AbortSignal } = {},
): Promise<SigopComputed> {
  const d = source.data;
  const res: SigopResult = await sigopOf(d, {
    time: d.time, values: d.values, labels: d.labels, units: d.units,
    metadata: d.metadata, cat_levels: d.cat_levels, level_order: d.level_order,
  }, { method: p.method, channels: p.channels, args: p.args }, opts.signal);
  const provenance = { sigop_of: source.name, sigop_method: p.method };
  return {
    data: blanksToNaN({ ...res.dataset, metadata: { ...res.dataset.metadata, ...provenance } }),
    name: sigopOutputName(p, source.name),
    warnings: res.warnings.map((text) => ({ code: "sigop", text, info: true })),
    flagged: res.flagged,
    rowsIn: res.rows_in,
    rowsOut: res.rows_out,
  };
}

/** `computeSigop` over a dataset's analysis view read through the step's recorded range. A row-keeping method writes its
 *  result on the view's rows, blank outside the range; a method that makes a new axis or fewer rows (inverse FFT,
 *  Reduce XY, the wavelet transforms) takes the subset as its whole input. */
export async function computeSigopRanged(
  p: SigopParams,
  dataset: Dataset,
  opts: { signal?: AbortSignal } = {},
): Promise<SigopComputed> {
  const ranged = rangedInput(dataset, p.fitRange, SPECTRAL_NEED, "signal range", p.channels.length ? p.channels : undefined);
  const r = await computeSigop(p, { name: dataset.name, data: ranged.input }, opts);
  if (!ranged.positions || !ROW_KEEPING_SIGOP.has(p.method)) return r;
  if (!sameRows(ranged.input, r.data)) throw new Error(`"${p.method}" did not return the rows of the range, so it cannot be written blank outside it.`);
  return { ...r, data: blankOutside(ranged, r.data) };
}

/** Validate a recorded `sigop` step's params (a .dwk / template is user-editable JSON). */
export function sigopParamsOf(raw: Record<string, unknown>): SigopParams {
  const method = String(raw.method ?? "") as SigopMethod;
  if (!SIGOP_METHODS.includes(method)) throw new Error(`unknown signal operation "${method}"`);
  const channels = raw.channels ?? [];
  if (!Array.isArray(channels) || !channels.every((c) => Number.isInteger(c))) {
    throw new Error(`"${method}" needs integer "channels"`);
  }
  const args = (raw.args ?? {}) as Record<string, unknown>;
  const clean: SigopArgs = {};
  for (const [k, v] of Object.entries(args)) {
    if (typeof v === "number" || typeof v === "string" || typeof v === "boolean") clean[k] = v;
    else throw new Error(`"${method}" argument "${k}" must be a number, text or yes/no`);
  }
  if (method === "ifft") {
    const [m, p] = [clean.magnitudeChannel, clean.phaseChannel];
    if (!Number.isInteger(m) || !Number.isInteger(p) || (m as number) < 0 || (p as number) < 0 || m === p) {
      throw new Error('"ifft" needs two different whole-number column indices (magnitudeChannel, phaseChannel)');
    }
  }
  const xUnit = typeof raw.xUnit === "string" ? raw.xUnit : undefined;
  const fitRange = signalRangeParse(raw.fitRange);
  return { op: "sigop", method, channels: channels as number[], args: clean, ...(xUnit !== undefined ? { xUnit } : {}), ...(fitRange ? { fitRange } : {}) };
}
