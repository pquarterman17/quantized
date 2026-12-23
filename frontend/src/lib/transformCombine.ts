// Combine scans as a recordable transform (the `combine` op of lib/transformRun).
// Scans taken at different count times (or one scan plus a background) become
// ONE curve with honest error bars: rate = counts / count time, each scan's own
// background scans subtracted, footprint, scaled to the previous scan over the
// overlap, joined (calc.combine_scans). The primary dataset is the first scan;
// `with` lists every other input, the scans first and then the background
// scans, so the recalc graph marks the output out of date when ANY of them
// changes. `specs` (same order as [primary, ...with]) hold what the user typed.
// Lazy: only the Combine scans window and the transform runner import this.

import { combineScans, type CombineCurve, type CombineWireOptions, type CombineWireScan } from "./api/combineScans";
import type { ErrorBinding } from "./errorRoles";
import type { DatasetRef, TransformPreview } from "./transformRun";
import type { TransformWarning } from "./transformWarnings";
import type { DataStruct, Dataset } from "./types";

export interface CombineScanSpec {
  /** Seconds (or monitor counts) typed by the user; null = read it from the file. */
  exposure: number | null;
  /** Typed absolute scale factor (locked); null = fit it to the previous scan. */
  scale: number | null;
  /** Indices into the BACKGROUND list: this scan's own background scans. */
  bg: number[];
}

export type CombineOptions = CombineWireOptions;

export interface CombineParams {
  op: "combine";
  /** The y column (by name) every scan contributes; "" = each one's first. */
  channel: string;
  /** The first `nScans` of [primary, ...with] are scans, the rest backgrounds. */
  nScans: number;
  specs: CombineScanSpec[];
  options: CombineOptions;
  with: DatasetRef[];
}

export interface CombineInput {
  name: string;
  data: DataStruct;
  errorRoles?: ErrorBinding[];
}

export const DEFAULT_COMBINE_OPTIONS: CombineOptions = {
  bgFactor: 1, outsideBg: "drop", footprint: false, xMode: "two_theta", wavelength: null,
  beamWidth: 0.1, sampleLength: 10, profile: "tophat", overlap: "join", normalize: false, plateau: null,
};

const stem = (name: string): string => name.replace(/\.[^.]+$/, "");

/** Bound error binding of the y channel (the first one that describes it). */
export const COMBINE_ERROR_BINDING: ErrorBinding = { channel: 1, target: 0, axis: "y", side: "both" };

/** Count time the file recorded: one number, or one per point; null when it did not. */
export function fileExposure(meta: Record<string, unknown>, rows: number): number | number[] | null {
  for (const key of ["counting_time", "time_per_step"]) {
    const v = meta[key];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  }
  const many = meta["counting_times"];
  if (Array.isArray(many) && many.length === rows && many.every((v) => typeof v === "number" && v > 0)) return many as number[];
  return null;
}

/** The attenuator factors the importer multiplied into the counts (per point). */
export function fileAttenuation(meta: Record<string, unknown>, rows: number): number | number[] {
  const a = meta["attenuation_factors"];
  return Array.isArray(a) && a.length === rows && a.every((v) => typeof v === "number" && v > 0) ? (a as number[]) : 1;
}

/** A column in counts per second (or a normalised rate) rather than raw counts. */
export function isRateUnit(unit: string): boolean {
  return /\/\s*s\b|cps|per\s*s|rate|norm|^r$|^1$/i.test(unit.trim()) || unit.trim() === "";
}

function wireScan(inp: CombineInput, channel: string, spec: CombineScanSpec): CombineWireScan {
  const d = inp.data;
  const ch = Math.max(0, channel ? d.labels.indexOf(channel) : 0);
  const bind = (inp.errorRoles ?? []).find((b) => b.axis === "y" && b.target === ch);
  const rows: number[] = [];
  for (let i = 0; i < d.time.length; i++) {
    const ok = Number.isFinite(d.time[i]) && Number.isFinite(d.values[i]?.[ch]) && (!bind || Number.isFinite(d.values[i]?.[bind.channel]));
    if (ok) rows.push(i);
  }
  const pick = <T,>(v: T | T[]): T | T[] => (Array.isArray(v) ? rows.map((i) => v[i]) : v);
  const fileT = fileExposure(d.metadata, d.time.length);
  const exposure = spec.exposure ?? fileT;
  const unit = d.units[ch] ?? "";
  const unitIsRate = isRateUnit(unit) && !(d.metadata["intensity_tag"] === "counts" && /count/i.test(unit));
  return {
    name: inp.name,
    x: rows.map((i) => d.time[i]),
    y: rows.map((i) => d.values[i][ch]),
    yUnit: unitIsRate ? "rate" : "counts",
    exposure: exposure == null ? null : pick(exposure),
    err: bind ? rows.map((i) => d.values[i][bind.channel]) : null,
    attenuation: pick(fileAttenuation(d.metadata, d.time.length)),
    xUnit: String(d.metadata["x_column_unit"] ?? ""),
    scale: spec.scale,
    bg: spec.bg,
  };
}

export interface CombineComputed {
  data: DataStruct;
  name: string;
  warnings: TransformWarning[];
  curve: CombineCurve;
  datasetPatch: Partial<Dataset>;
}

/** THE compute for the window's preview, the commit and the replay: `inputs[0]` is the primary. */
export async function computeCombine(p: CombineParams, inputs: readonly CombineInput[], opts: { signal?: AbortSignal } = {}): Promise<CombineComputed> {
  if (inputs.length !== p.specs.length) throw new Error("the recorded settings do not match the inputs");
  const wire = inputs.map((inp, i) => wireScan(inp, p.channel, p.specs[i]));
  const res = await combineScans(
    { scans: wire.slice(0, p.nScans), backgrounds: wire.slice(p.nScans).map((w) => ({ ...w, bg: [] })), options: p.options },
    opts.signal,
  );
  const curve = Object.values(res.curves)[0];
  if (!curve) throw new Error("nothing to combine");
  const primary = inputs[0];
  const meta: Record<string, unknown> = {};
  for (const k of ["wavelength_a", "x_column_name", "x_column_unit"]) if (primary.data.metadata[k] !== undefined) meta[k] = primary.data.metadata[k];
  meta["combine_scans"] = { scans: curve.scans.map((s) => ({ name: s.name, scale: s.scale, scaleErr: s.scaleErr, scaleSource: s.scaleSource })), footprint: p.options.footprint, overlap: p.options.overlap, reference: curve.reference };
  if (p.options.footprint) meta["footprint_corrected"] = true;
  const label = p.channel || primary.data.labels[0] || "Intensity";
  const data: DataStruct = {
    time: curve.x,
    values: curve.x.map((_, i) => [curve.y[i], curve.err[i], p.nScans > 1 ? curve.source[i] : 0, curve.nPooled[i]]),
    labels: [label, `${label} error`, "Source scan", "Points pooled"],
    units: [p.options.normalize ? "" : "counts/s", p.options.normalize ? "" : "counts/s", "", ""],
    metadata: meta,
  };
  const warnings: TransformWarning[] = curve.notes.map((text) => ({ code: "rows-dropped", text, info: true }));
  return {
    data,
    name: `${stem(primary.name)} combined (${p.nScans} scan${p.nScans === 1 ? "" : "s"})`,
    warnings,
    curve,
    datasetPatch: { errorRoles: [COMBINE_ERROR_BINDING], columnDesignations: { 0: "Y", 1: "Y-error", 2: "disregard", 3: "disregard" } },
  };
}

/** The `combine` case of transformRun's compute: each scan's ANALYSIS rows in, the error bound as the joined curve's error. */
export async function combineTransform(
  p: CombineParams,
  all: readonly CombineInput[],
  preview: (title: string, data: DataStruct, warnings: TransformWarning[], inputs: [string, DataStruct][]) => TransformPreview,
  signal?: AbortSignal,
): Promise<{ data: DataStruct; name: string; preview: TransformPreview; datasetPatch: Partial<Dataset> }> {
  const r = await computeCombine(p, all, { signal });
  return { data: r.data, name: r.name, preview: preview("Combine scans", r.data, r.warnings, all.map((d) => [d.name, d.data])), datasetPatch: r.datasetPatch };
}

export function combineLabel(p: CombineParams, primaryName: string): string {
  const bgs = p.with.length + 1 - p.nScans;
  return `Combine ${p.nScans} scan${p.nScans === 1 ? "" : "s"} (${primaryName}${p.nScans > 1 ? ", …" : ""})${bgs ? ` minus ${bgs} background${bgs === 1 ? "" : "s"}` : ""}`;
}

/** Validate a recorded `combine` step (user-editable JSON), or throw. */
export function combineParamsOf(raw: Record<string, unknown>): CombineParams {
  const w = raw.with ?? [];
  if (!Array.isArray(w)) throw new Error('combine "with" must list the other datasets');
  const refs = w.map((v) => {
    const o = (v ?? {}) as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id) throw new Error("combine has a recorded dataset with no id");
    return { id: o.id, name: typeof o.name === "string" ? o.name : o.id };
  });
  const nScans = Number(raw.nScans);
  if (!Number.isInteger(nScans) || nScans < 1 || nScans > refs.length + 1) throw new Error('combine needs "nScans" of at least 1');
  const specsRaw = Array.isArray(raw.specs) ? raw.specs : [];
  if (specsRaw.length !== refs.length + 1) throw new Error('combine "specs" must hold one entry per input');
  const specs = specsRaw.map((v) => {
    const o = (v ?? {}) as Record<string, unknown>;
    const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
    return { exposure: num(o.exposure), scale: num(o.scale), bg: Array.isArray(o.bg) ? o.bg.filter((n): n is number => Number.isInteger(n)) : [] };
  });
  const o = { ...DEFAULT_COMBINE_OPTIONS, ...((raw.options ?? {}) as Partial<CombineOptions>) };
  return { op: "combine", channel: typeof raw.channel === "string" ? raw.channel : "", nScans, specs, options: o, with: refs };
}
