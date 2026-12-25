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
import { joinedUnit, matchUnits } from "./combineUnitCheck";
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
  /** The typed scales and the background factor go on top of the conversion between percent and R (absent in older settings, from
   *  before there was one: there they may be the conversion). */
  unitsConverted?: true;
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
  // Counts per second and per something else (mA, monitor): as written, and never divided by the time again.
  if (!counts && u.kind === "ratePer")
    return { yUnit: "rate", factor: 1, out: text, ...(measured ? {} : { note: `${inp.name}: the unit "${text}" is divided by more than the time. The error bars are made as if it were counts per second.` }) };
  // A column that only its name calls reflectivity is counts once a count time is typed for it.
  const divided = u.kind === "relative" || u.kind === "percent" || (u.kind === "blank" && measured && !exposure.typed && REFLECTIVITY.test(inp.data.labels[ch] ?? ""));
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
  const exposed = (v: number | number[]): number | number[] | null => {
    if (!Array.isArray(v)) return v;
    const times = rows.map((i) => v[i]);
    // A rate (or R) with its own error bars does not use the time.
    if (read.yUnit === "rate" && bind && times.some((t) => t == null)) return null;
    if (times.some((t) => t == null)) throw new Error(`${inp.name}: a point has no count time (it was added by hand, or appended from a file without one); type one count time for the scan, or exclude the point`);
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
  const shown = read.out === "counts/s" && read.yUnit === "rate" && read.factor === 1 ? unit : read.out;
  return shown ? `${label} (${shown})` : label;
}

/** The options as the backend gets them: the footprint only when it is complete. */
export function wireOptions(o: CombineOptions): CombineWireOptions {
  const { divideBy: _d, sharedScale, ...wire } = o;
  return { ...wire, ...(sharedScale ? { sharedScale } : {}), footprint: footprintReady(o), xMode: o.xMode || "two_theta" };
}

/** The rows of the saved worksheet: each x as often as the curve that has it most often ("Keep both", or a scan that measured an x
 *  twice), and for every curve the row of each of its points. */
function joinedRows(curves: CombineComputed["curves"]): { xs: number[]; rowOf: number[][] } {
  const most = new Map<number, number>();
  const nth = curves.map(({ curve }) => {
    const seen = new Map<number, number>();
    return curve.x.map((x) => {
      const k = seen.get(x) ?? 0;
      seen.set(x, k + 1);
      most.set(x, Math.max(most.get(x) ?? 0, k + 1));
      return k;
    });
  });
  const xs: number[] = [];
  const first = new Map<number, number>();
  for (const [x, n] of [...most].sort((a, b) => a[0] - b[0])) {
    first.set(x, xs.length);
    for (let k = 0; k < n; k++) xs.push(x);
  }
  return { xs, rowOf: curves.map(({ curve }, c) => curve.x.map((x, i) => first.get(x)! + nth[c][i])) };
}

/** The joined x resolution per row of `xs`: every point needs one, and the curves must agree where they share
 *  a point. null otherwise, so a worksheet never carries a resolution for only part of its points. */
function joinedResolution(curves: CombineComputed["curves"], xs: readonly number[], rowOf: readonly number[][]): number[] | null {
  const out: number[] = xs.map(() => Number.NaN);
  for (const [c, { curve }] of curves.entries())
    for (let i = 0; i < curve.x.length; i++) {
      const [row, v] = [rowOf[c][i], curve.dx?.[i]];
      if (typeof v !== "number" || !Number.isFinite(v)) return null;
      if (Number.isFinite(out[row]) && Math.abs(out[row] - v) > 1e-6 * Math.abs(v)) return null;
      out[row] = v;
    }
  return out;
}

/** How calc/combine_scans words the note of a scale fitted on all curves together. */
const SHARED_NOTE = "one scale for all cross sections";

/** THE compute for the window's preview, the commit and the replay: `inputs[0]` is the primary. */
export async function computeCombine(p: CombineParams, inputs: readonly CombineInput[], opts: { signal?: AbortSignal } = {}): Promise<CombineComputed> {
  if (inputs.length !== p.specs.length) throw new Error("the recorded settings do not match the inputs");
  const labels = p.channels.length ? p.channels : [inputs[0].data.labels[0] ?? ""];
  const curves: CombineComputed["curves"] = [];
  const outUnits: string[] = [];
  const unitNotes = new Set<string>();
  let someResolution = false;
  const shared = p.options.sharedScale === true && labels.length > 1;
  const read = labels.map((label) => {
    const own = inputs.map((inp, i) => wireScan(inp, label, p.specs[i]));
    const matched = matchUnits(own, p.nScans, p.options.bgFactor, !p.unitsConverted);
    for (const text of matched.notes) unitNotes.add(text);
    for (const r of own) if (r.read.note) unitNotes.add(r.read.note);
    someResolution ||= matched.scans.some((s) => s.wire.dx);
    return { label, ...matched };
  });
  const request = (scans: CombineWireScan[], backgrounds: CombineWireScan[]) => combineScans({ scans, backgrounds, options: wireOptions(p.options) }, opts.signal);
  // One scale for all cross sections: every curve goes in ONE request, each column saying which scan it is from.
  let joint: Record<string, CombineCurve> | null = null;
  if (shared) {
    const scans: CombineWireScan[] = [];
    const backgrounds: CombineWireScan[] = [];
    for (const r of read) {
      const at = backgrounds.length;
      scans.push(...r.scans.map((s, i) => ({ ...s.wire, bg: (s.wire.bg ?? []).map((b) => b + at), curve: r.label, scan: i })));
      backgrounds.push(...r.backgrounds.map((b) => ({ ...b.wire, bg: [], curve: r.label })));
    }
    joint = (await request(scans, backgrounds)).curves;
  }
  for (const { label, scans, backgrounds } of read) {
    const joined = joint ? joint[label] : Object.values((await request(scans.map((s) => s.wire), backgrounds.map((b) => ({ ...b.wire, bg: [] })))).curves)[0];
    if (!joined) throw new Error("nothing to combine");
    // A typed scale is reported as it was typed.
    const asTyped = <S extends { scale: number; scaleSource: string }>(s: S, i: number): S => (s.scaleSource === "typed" ? { ...s, scale: p.specs[i].scale ?? s.scale } : s);
    const curve = { ...joined, scans: joined.scans.map((s, k) => asTyped(s, joined.order[k])), ...(joined.allScans ? { allScans: joined.allScans.map((s) => asTyped(s, s.scan)) } : {}) };
    const { base, notes } = joinedUnit(scans, curve);
    for (const text of notes) unitNotes.add(text);
    // Named after the first scan, unless the curve starts with one of another kind and so is in ITS unit.
    const unit = scans[base].read;
    const ch = inputs[base].data.labels.indexOf(label);
    outUnits.push(unit.out);
    curves.push({ label, curve: divided(curve, divisor(p.options)), yTitle: yTitleOf(p.options, label, inputs[base].data.units[Math.max(ch, 0)] ?? "", unit) });
  }
  const primary = inputs[0];
  const meta: Record<string, unknown> = {};
  for (const k of ["wavelength_a", "x_column_name", "x_column_unit"]) if (primary.data.metadata[k] !== undefined) meta[k] = primary.data.metadata[k];
  const first = curves[0].curve;
  const fp = footprintReady(p.options);
  meta["combine_scans"] = { curves: labels, scans: (first.allScans ?? first.scans).map((s) => ({ name: s.name, scale: s.scale, scaleErr: s.scaleErr, scaleSource: s.scaleSource })), footprint: fp, overlap: p.options.overlap, reference: first.reference, ...(shared ? { sharedScale: true, fittedOn: first.seams.map((s) => s.fittedOn ?? []) } : {}) };
  if (fp) meta["footprint_corrected"] = true;
  // The angle offset error of detector-map curves (not in dR): the joined curve keeps the largest.
  const offsetErrors = inputs.map((i) => i.data.metadata["theta_offset_uncertainty_deg"]).filter((v): v is number => typeof v === "number" && v > 0);
  if (offsetErrors.length) meta["theta_offset_uncertainty_deg"] = Math.max(...offsetErrors);
  // A curve is blank where it has no point (its own grid is never bent onto another's).
  const { xs, rowOf } = joinedRows(curves);
  const column = (k: number, values: readonly number[]): number[] => {
    const col: number[] = xs.map(() => Number.NaN);
    values.forEach((v, i) => { col[rowOf[k][i]] = v; });
    return col;
  };
  const single = curves.length === 1;
  const div = divisor(p.options);
  const cols: number[][] = [];
  const labelsOut: string[] = [];
  curves.forEach(({ label, curve }, k) => {
    cols.push(column(k, curve.y), column(k, curve.err));
    labelsOut.push(label, `${label} error`);
  });
  if (single) {
    const c = first;
    cols.push(column(0, c.x.map((_, i) => (p.nScans > 1 ? c.source[i] : 0))), column(0, c.nPooled));
    labelsOut.push("Source scan", "Points pooled");
  }
  const unitOf = (k: number): string => (p.options.normalize || div !== 1 ? "" : outUnits[k]);
  const dq = someResolution ? joinedResolution(curves, xs, rowOf) : null;
  const dqCol = dq ? cols.push(dq) - 1 : -1;
  if (dq) labelsOut.push("dQ");
  const data: DataStruct = {
    time: xs,
    values: xs.map((_, r) => cols.map((c) => c[r])),
    labels: labelsOut,
    units: labelsOut.map((_, i) => (i < curves.length * 2 ? unitOf(Math.floor(i / 2)) : i === dqCol ? String(primary.data.metadata["x_column_unit"] ?? "") : "")),
    metadata: meta,
  };
  // A note about the shared scale is every curve's: said once, without a curve's name.
  const noted = new Set(curves.flatMap((c) => c.curve.notes.map((text) => (single || (shared && text.includes(SHARED_NOTE)) ? text : `${c.label}: ${text}`))));
  const warnings: TransformWarning[] = [...noted].map((text) => ({ code: "rows-dropped", text, info: true }));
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
  const one = p.options.sharedScale && p.channels.length > 1 ? `, ${SHARED_NOTE}` : "";
  return `Combine ${p.nScans} scan${p.nScans === 1 ? "" : "s"} (${primaryName}${p.nScans > 1 ? ", …" : ""})${bgs ? ` minus ${bgs} background${bgs === 1 ? "" : "s"}` : ""}${one}`;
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
  return { op: "combine", channels, nScans, specs, ...(raw.unitsConverted === true ? { unitsConverted: true as const } : {}), options: o, with: refs };
}
