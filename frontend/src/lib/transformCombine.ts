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
import { intensityUnit } from "./intensityUnit";
import type { DatasetRef, TransformPreview } from "./transformRun";
import type { TransformWarning } from "./transformWarnings";
import type { DataStruct, Dataset } from "./types";
import { EXTENSION } from "./nameTail";

export interface CombineScanSpec {
  /** Seconds (or monitor counts) typed by the user; null = read it from the file. */
  exposure: number | null;
  /** Typed absolute scale factor (locked); null = fit it to the previous scan. */
  scale: number | null;
  /** Indices into the BACKGROUND list: this scan's own background scans. */
  bg: number[];
}

/** `xMode` is "" until the user (or the file) says what x is: no footprint is applied before. */
export type CombineOptions = Omit<CombineWireOptions, "xMode"> & {
  xMode: "" | CombineWireOptions["xMode"];
  /** The direct beam (or any reference rate) the joined curve is divided by: reflectivity R instead of counts per second. */
  divideBy?: number | null;
};

/** The footprint is applied only when it is on AND x is named AND both lengths are typed. */
export function footprintReady(o: Pick<CombineOptions, "footprint" | "xMode" | "beamWidth" | "sampleLength" | "wavelength">): boolean {
  return o.footprint && o.xMode !== "" && o.beamWidth > 0 && o.sampleLength > 0 && (o.xMode !== "q" || (o.wavelength ?? 0) > 0);
}

/** What a footprint that is switched on still lacks, in plain words ("" when nothing). */
export function footprintMissing(o: Pick<CombineOptions, "footprint" | "xMode" | "beamWidth" | "sampleLength" | "wavelength">): string {
  if (!o.footprint) return "";
  if (o.xMode === "") return "Choose what x is.";
  if (!(o.beamWidth > 0) || !(o.sampleLength > 0)) return "Type the beam width and the sample length.";
  if (o.xMode === "q" && !((o.wavelength ?? 0) > 0)) return "Type the wavelength.";
  return "";
}

export interface CombineParams {
  op: "combine";
  /** The curves (y columns, by name) joined, each with its own: ++ and -- are never mixed. Empty = the first column. */
  channels: string[];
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
  bgFactor: 1, outsideBg: "drop", footprint: false, xMode: "", wavelength: null,
  beamWidth: 0, sampleLength: 0, profile: "tophat", overlap: "join", normalize: false, plateau: null,
};

const stem = (name: string): string => name.replace(EXTENSION, "");

/** One positive number per row. A row added by hand has no entry (blank): that is no reason to forget the others. */
const perPoint = (list: unknown, rows: number): list is number[] =>
  Array.isArray(list) && list.length === rows && list.some((v) => v != null) && list.every((v) => v == null || (typeof v === "number" && v > 0));

/** Count time the file recorded: one number, or one per point (blank for an added row); null when it did not. */
export function fileExposure(meta: Record<string, unknown>, rows: number): number | number[] | null {
  for (const key of ["counting_time", "time_per_step"]) {
    const v = meta[key];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  }
  const many = meta["counting_times"];
  return perPoint(many, rows) ? many : null;
}

/** The attenuator factors the importer multiplied into the counts, for the `used` rows of a sheet of `rows`: 1 when the file has
 *  none, null when its list no longer fits the rows (the detected counts, so the error bars, cannot be known then). */
export function fileAttenuation(meta: Record<string, unknown>, rows: number, used: readonly number[]): number | number[] | null {
  const a = meta["attenuation_factors"];
  if (!Array.isArray(a)) return 1;
  const part = a.length === rows ? used.map((i): unknown => a[i] ?? 1) : []; // blank: a point added by hand, its value typed in
  return part.length === used.length && part.every((v): v is number => typeof v === "number" && v > 0) ? part : null;
}

/** How a scan's column is read: whether it still has to be divided by the count time, what brings it to counts (per second), the
 *  unit it comes out in, and what the user should know. */
interface Reading {
  yUnit: "counts" | "rate";
  factor: number;
  out: string;
  note?: string;
}

const REFLECTIVITY = /^(?:r|reflectivity)(?:$|[^a-z])/i;

/** `measured`: the column has its own error bars. `typed`: the user gave this scan a count time. */
export function readColumn(inp: CombineInput, ch: number, measured: boolean, exposure: { typed: boolean; known: boolean }): Reading {
  const text = inp.data.units[ch] ?? "";
  const u = intensityUnit(text);
  // The importer's own word that the numbers are counts, over a unit that says counts per time.
  const counts = u.kind === "counts" || (inp.data.metadata["intensity_tag"] === "counts" && /count/i.test(text));
  if (!counts && u.kind === "rate") return { yUnit: "rate", factor: u.factor, out: "counts/s" };
  const divided = u.kind === "relative" || u.kind === "percent" || (u.kind === "blank" && measured && REFLECTIVITY.test(inp.data.labels[ch] ?? ""));
  if (divided && !measured) throw new Error(`${inp.name}: "${inp.data.labels[ch]}" is already divided by the beam, so its error bars cannot come from the counts. Set its error column first.`);
  // Reduced data: its values and errors stay as they are, and so does its unit.
  if (divided || (u.kind === "other" && !exposure.typed && measured)) return { yUnit: "rate", factor: 1, out: text };
  const factor = u.kind === "counts" ? u.factor : 1;
  if (measured && !exposure.known) return { yUnit: "counts", factor: 1, out: text };
  return {
    yUnit: "counts", factor, out: "counts/s",
    ...(u.kind === "other" ? { note: `${inp.name}: the unit "${text}" is neither counts nor counts per second. The numbers are read as counts.` } : {}),
  };
}

/** The measured (y) columns a dataset offers: not an error column, not a category. Cross sections (++ and --), detectors, counts and rates. */
export function candidateColumns(d: DataStruct, errorRoles: readonly ErrorBinding[] = []): string[] {
  const errCols = new Set(errorRoles.map((b) => b.channel));
  return d.labels.filter((_, i) => !errCols.has(i) && !d.cat_levels?.[i]);
}

/** The curves a set of scans can all join: the columns every one of them has. */
export function commonColumns(inputs: readonly CombineInput[]): string[] {
  const lists = inputs.map((i) => candidateColumns(i.data, i.errorRoles));
  return (lists[0] ?? []).filter((l) => lists.every((x) => x.includes(l)));
}

function wireScan(inp: CombineInput, label: string, spec: CombineScanSpec): { wire: CombineWireScan; read: Reading } {
  const d = inp.data;
  const ch = label ? d.labels.indexOf(label) : 0;
  if (ch < 0) throw new Error(`${inp.name} has no column "${label}"`);
  const bind = (inp.errorRoles ?? []).find((b) => b.axis === "y" && b.target === ch);
  const rows: number[] = [];
  for (let i = 0; i < d.time.length; i++) {
    const ok = Number.isFinite(d.time[i]) && Number.isFinite(d.values[i]?.[ch]) && (!bind || Number.isFinite(d.values[i]?.[bind.channel]));
    if (ok) rows.push(i);
  }
  const res = (inp.errorRoles ?? []).find((b) => b.axis === "x" && b.target === -1);
  const dx = res && rows.every((i) => Number.isFinite(d.values[i][res.channel])) ? rows.map((i) => d.values[i][res.channel]) : null;
  const exposed = (v: number | number[]): number | number[] => {
    if (!Array.isArray(v)) return v;
    const times = rows.map((i) => v[i]);
    if (times.some((t) => t == null)) throw new Error(`${inp.name}: a point added by hand has no count time; type one count time for the scan, or exclude the point`);
    return times;
  };
  const exposure = spec.exposure ?? fileExposure(d.metadata, d.time.length);
  // A unit the file does not state is read as raw counts, and the window shows it.
  const read = readColumn(inp, ch, !!bind, { typed: spec.exposure != null, known: exposure != null });
  const attenuation = fileAttenuation(d.metadata, d.time.length, rows);
  if (attenuation === null && !bind) throw new Error(`${inp.name}: the attenuator factors of the file no longer fit its rows, so the error bars cannot be made. Import the file again.`);
  const wire: CombineWireScan = {
    name: inp.name,
    x: rows.map((i) => d.time[i]),
    y: rows.map((i) => d.values[i][ch] * read.factor),
    yUnit: read.yUnit,
    exposure: exposure == null ? null : exposed(exposure),
    err: bind ? rows.map((i) => d.values[i][bind.channel] * read.factor) : null,
    attenuation: attenuation ?? 1,
    ...(dx ? { dx } : {}),
    // A second footprint correction is refused by the engine.
    ...(d.metadata["footprint_corrected"] === true ? { footprintDone: true } : {}),
    xUnit: String(d.metadata["x_column_unit"] ?? ""),
    scale: spec.scale,
    bg: spec.bg,
  };
  return { wire, read };
}

export interface CombineComputed {
  data: DataStruct;
  name: string;
  warnings: TransformWarning[];
  /** One joined curve per column joined, in order (the window shows one at a time). */
  /** The curves as plotted AND saved: divided, normalised, footprint-corrected; `yTitle` is their axis title. */
  curves: { label: string; curve: CombineCurve; yTitle: string }[];
  datasetPatch: Partial<Dataset>;
}

/** The direct beam the curve is divided by (1 = not divided). */
export const divisor = (o: Pick<CombineOptions, "divideBy">): number => (o.divideBy != null && o.divideBy > 0 ? o.divideBy : 1);

/** Divide a joined curve (and every scan drawn with it) by `d`, in ONE place: the plot and the saved worksheet read the result. */
function divided(c: CombineCurve, d: number): CombineCurve {
  if (d === 1) return c;
  return { ...c, y: c.y.map((v) => v / d), err: c.err.map((v) => v / d), scanCurves: c.scanCurves.map((s) => ({ ...s, y: s.y.map((v) => v / d) })) };
}

/** The y axis title the plot shows and the saved column carries. */
function yTitleOf(o: CombineOptions, label: string, unit: string, read: Reading): string {
  if (divisor(o) !== 1) return "R";
  if (o.normalize) return `${label} (normalised)`;
  const shown = read.yUnit === "rate" && read.factor === 1 ? unit : read.out;
  return shown ? `${label} (${shown})` : label;
}

/** The options as the backend gets them: the footprint only when it is complete. */
export function wireOptions(o: CombineOptions): CombineWireOptions {
  const { divideBy: _d, ...wire } = o;
  return { ...wire, footprint: footprintReady(o), xMode: o.xMode || "two_theta" };
}

/** The joined x resolution per row of `xs`: every point needs one, and the curves must agree where they share
 *  a point. null otherwise, so a worksheet never carries a resolution for only part of its points. */
function joinedResolution(curves: CombineComputed["curves"], xs: readonly number[], at: ReadonlyMap<number, number>): number[] | null {
  const out: number[] = xs.map(() => Number.NaN);
  for (const { curve } of curves)
    for (let i = 0; i < curve.x.length; i++) {
      const [row, v] = [at.get(curve.x[i])!, curve.dx?.[i]];
      if (typeof v !== "number" || !Number.isFinite(v)) return null;
      if (Number.isFinite(out[row]) && Math.abs(out[row] - v) > 1e-6 * Math.abs(v)) return null;
      out[row] = v;
    }
  return out;
}

/** THE compute for the window's preview, the commit and the replay: `inputs[0]` is the primary. */
export async function computeCombine(p: CombineParams, inputs: readonly CombineInput[], opts: { signal?: AbortSignal } = {}): Promise<CombineComputed> {
  if (inputs.length !== p.specs.length) throw new Error("the recorded settings do not match the inputs");
  const labels = p.channels.length ? p.channels : [inputs[0].data.labels[0] ?? ""];
  const curves: CombineComputed["curves"] = [];
  const outUnits: string[] = [];
  const unitNotes = new Set<string>();
  let someResolution = false;
  for (const label of labels) {
    const read = inputs.map((inp, i) => wireScan(inp, label, p.specs[i]));
    const wire = read.map((r) => r.wire);
    for (const r of read) if (r.read.note) unitNotes.add(r.read.note);
    outUnits.push(read[0].read.out);
    someResolution ||= wire.slice(0, p.nScans).some((w) => w.dx);
    const res = await combineScans(
      { scans: wire.slice(0, p.nScans), backgrounds: wire.slice(p.nScans).map((w) => ({ ...w, bg: [] })), options: wireOptions(p.options) },
      opts.signal,
    );
    const curve = Object.values(res.curves)[0];
    if (!curve) throw new Error("nothing to combine");
    const ch = inputs[0].data.labels.indexOf(label);
    curves.push({ label, curve: divided(curve, divisor(p.options)), yTitle: yTitleOf(p.options, label, inputs[0].data.units[Math.max(ch, 0)] ?? "", read[0].read) });
  }
  const primary = inputs[0];
  const meta: Record<string, unknown> = {};
  for (const k of ["wavelength_a", "x_column_name", "x_column_unit"]) if (primary.data.metadata[k] !== undefined) meta[k] = primary.data.metadata[k];
  const first = curves[0].curve;
  const fp = footprintReady(p.options);
  meta["combine_scans"] = { curves: labels, scans: first.scans.map((s) => ({ name: s.name, scale: s.scale, scaleErr: s.scaleErr, scaleSource: s.scaleSource })), footprint: fp, overlap: p.options.overlap, reference: first.reference };
  if (fp) meta["footprint_corrected"] = true;
  // The angle offset error of detector-map curves (not in dR): the joined curve keeps the largest.
  const offsetErrors = inputs.map((i) => i.data.metadata["theta_offset_uncertainty_deg"]).filter((v): v is number => typeof v === "number" && v > 0);
  if (offsetErrors.length) meta["theta_offset_uncertainty_deg"] = Math.max(...offsetErrors);
  // One row per distinct x; a curve is blank where it has no point (its own grid is never bent onto another's).
  const xs = [...new Set(curves.flatMap((c) => c.curve.x))].sort((a, b) => a - b);
  const at = new Map(xs.map((x, i) => [x, i]));
  const single = curves.length === 1;
  const div = divisor(p.options);
  const cols: number[][] = [];
  const labelsOut: string[] = [];
  for (const { label, curve } of curves) {
    const y: number[] = xs.map(() => Number.NaN);
    const e: number[] = xs.map(() => Number.NaN);
    curve.x.forEach((x, i) => { y[at.get(x)!] = curve.y[i]; e[at.get(x)!] = curve.err[i]; });
    cols.push(y, e);
    labelsOut.push(label, `${label} error`);
  }
  if (single) {
    const c = first;
    cols.push(c.x.map((_, i) => (p.nScans > 1 ? c.source[i] : 0)), c.nPooled);
    labelsOut.push("Source scan", "Points pooled");
  }
  const unitOf = (k: number): string => (p.options.normalize || div !== 1 ? "" : outUnits[k]);
  const dq = someResolution ? joinedResolution(curves, xs, at) : null;
  const dqCol = dq ? cols.push(dq) - 1 : -1;
  if (dq) labelsOut.push("dQ");
  const data: DataStruct = {
    time: xs,
    values: xs.map((_, r) => cols.map((c) => c[r])),
    labels: labelsOut,
    units: labelsOut.map((_, i) => (i < curves.length * 2 ? unitOf(Math.floor(i / 2)) : i === dqCol ? String(primary.data.metadata["x_column_unit"] ?? "") : "")),
    metadata: meta,
  };
  const warnings: TransformWarning[] = curves.flatMap((c) => c.curve.notes.map((text): TransformWarning => ({ code: "rows-dropped", text: single ? text : `${c.label}: ${text}`, info: true })));
  for (const text of unitNotes) warnings.push({ code: "rows-dropped", text, info: true });
  if (someResolution && !dq) warnings.push({ code: "rows-dropped", text: "The x resolution is left out: not every point has one.", info: true });
  const designations: Record<number, string> = {};
  labelsOut.forEach((_, i) => { designations[i] = i < curves.length * 2 ? (i % 2 ? "Y-error" : "Y") : "disregard"; });
  return {
    data,
    name: `${stem(primary.name)} combined (${p.nScans} scan${p.nScans === 1 ? "" : "s"})`,
    warnings,
    curves,
    datasetPatch: {
      errorRoles: [
        ...curves.map((_, k): ErrorBinding => ({ channel: 2 * k + 1, target: 2 * k, axis: "y", side: "both" })),
        ...(dq ? [{ channel: dqCol, target: -1, axis: "x", side: "both" } satisfies ErrorBinding] : []),
      ],
      columnDesignations: designations as never,
    },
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
  const channels = Array.isArray(raw.channels) ? raw.channels.filter((c): c is string => typeof c === "string") : typeof raw.channel === "string" && raw.channel ? [raw.channel] : [];
  return { op: "combine", channels, nScans, specs, options: o, with: refs };
}
