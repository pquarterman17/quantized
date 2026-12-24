// Reflectivity fit — the DURABLE fit record (P2.2 slice 3). Pure: no React, no
// store. A finished fit becomes a `ReflFitRecord` stored on every channel
// dataset (`Dataset.reflFits`, newest first, at most HISTORY_LIMIT), so it
// survives closing the workshop and a `.dwk` save/reopen.
//
// DESIGN NOTE — which precedent each part mirrors:
//   * Record on the dataset, one undo step per write, plain `useApp.setState`
//     writer instead of a slice: the durable XRD peak table (lib/peakTable.ts +
//     store/peakTables.ts, PR #404). Like `PeakTable.provenance.datasetId`, a
//     record is only shown for a dataset its channels actually name
//     (`recordsFor`), so a workbook copy that carried the field verbatim does
//     not present another dataset's fit as its own.
//   * Staleness is a DIGEST compared on read, never a recalc-graph edge or a
//     clear-on-write: the peak table's `fingerprint` (`peakDataFingerprint`).
//     History is kept even when the data changes — it is a log of what was
//     fit, and the view says "the data changed since this fit" instead.
//   * Non-finite numbers: the BUG-017/BUG-023 sentinel strings
//     (lib/nonFiniteCells.ts). The record is ENCODED here, before it reaches
//     the store, so the eager `.dwk` serializer and parser pass it through
//     verbatim and pay only for the passthrough (the eager bundle has no room
//     for a sanitizer); every field is validated here on READ (`decodeRecord`),
//     where a malformed record is skipped instead of failing the load — the
//     fail-soft contract `sanitizePeakTable` applies.
//   * Fit-curve datasets' provenance lives in `data.metadata.reflFit` and they
//     are placed in the source's workbook/folder: Freeze Copy's
//     `metadata.frozenFrom` + `createDerivedWorksheet`'s placement
//     (store/derivedWorksheets.ts). NOT `Dataset.derivedFrom`: that edge puts
//     a dataset in the recalc graph, whose executor would overwrite a fit
//     curve with its source's corrected data on the next recalc.
//   * Ids come from store/idSeq.ts's shared sequence (BUG-020), never a
//     page-lifetime counter; the record's `seq` (the "#n" in names) is derived
//     from the records already stored, so it is stable across reopen.
//   * Report: the same `reportEmit` → calc/report_emit path peak tables use.
//
// Column indices in a record are HINTS: every reader re-checks each against
// the column label stored beside it (reflFitRestore.ts's `resolveBinding`), so
// a removed or reordered column can never silently rebind a restored fit.

import type { SavedMagneticProfile } from "./reflFitMagneticTypes";
export type { SavedMagneticProfile };
import type { ReflFitParamResult, ReflFitResult, SplineMethod } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import type { SampleId, WsModel } from "../../../lib/reflWsModel";
import { objectiveSummary, type RequestParam } from "./reflFitModel";
import type { ChannelBinding, FitDataSettings, Spin, Weighting, XKind } from "./reflFitData";
import type { ModelLayer, Radiation } from "./reflModelTypes";
import { Bad, encodeStored, index, isObj, list, need, needNullable, num, numOrNull, oneOf, str } from "./reflFitCodec";
import { decodeJudgement } from "./reflFitVerdictCodec";
import { decodePosterior, type SavedPosterior } from "./reflPosterior";
import { SPLINE_METHODS, type GradedFitSpec } from "./reflGraded";
import { decodeWsModel } from "./reflFitWsCodec";
import { decodeRepeatSpec, REFL_FIT_RECORD_VERSION_REPEAT, type RepeatSpec } from "./reflFitRepeatCodec";
import { decodeCurves, nums } from "./reflFitCurvesCodec";

/** Version 1: one sample, ties only. Written for every fit that has no samples or expressions. */
export const REFL_FIT_RECORD_VERSION = 1;
/** Version 2: the fit used several samples or expressions; `model.ws` holds the workspace model.
 *  A release that only knows version 1 skips such a record (`decodeRecord` returns null for a version it does not know). */
export const REFL_FIT_RECORD_VERSION_WS = 2;
export { REFL_FIT_RECORD_VERSION_REPEAT, type RepeatSpec };
/** Fits kept per dataset; older ones drop off the end. */
export const HISTORY_LIMIT = 10;
/** Of those, only the newest this many keep their stored curves. A curve is
 *  up to 2,000 points (reflFitCurves.ts), so ten records of four channels
 *  could reach megabytes in a .dwk and in autosave's browser storage; older
 *  records keep parameters and results, and read "re-run to plot" like a
 *  record written before curves were stored. */
export const CURVE_HISTORY_LIMIT = 3;

/** One parameter as it was SENT (the fit's starting point and constraints). */
export type SavedParam = Omit<RequestParam, "min" | "max"> & {
  /** Null on a derived row (version 2 only). */
  min: number | null;
  max: number | null;
  /** The expression a derived row was set to (version 2 only). */
  expr?: string;
};

/** One channel as it was bound, with what is needed to re-validate it. */
export interface SavedChannel extends ChannelBinding {
  datasetName: string;
  rLabel: string;
  drLabel: string | null;
  dqLabel: string | null;
  /** λ (Å) this channel's 2θ → Q conversion used; null for Q data. */
  lambda: number | null;
  /** Digest of the points actually sent (`channelDigest`). */
  digest: string;
  /** The sample this curve was fitted against (version 2 only). */
  sample?: SampleId;
}

/** The fit response minus its curves (stored apart, in `SavedCurves`), plus
 *  the objective with its honest label. */
export type SavedFitResult = Omit<ReflFitResult, "curves" | "sld_profiles"> & {
  objective: { label: string; value: number | null };
};

/** One channel's fitted points as stored: q, the measured R and the model
 *  (null where the fit reported none). `total` is the point count before
 *  decimation (reflFitCurves.ts `MAX_CURVE_POINTS`); `total > q.length`
 *  means the stored curve is thinned. */
export interface SavedChannelCurve {
  label: string;
  spin: "+" | "-" | "+-" | "-+" | null;
  q: number[];
  r: number[];
  model: (number | null)[];
  /** The sample's stack the curve belongs to, "S1".. (version 2 only). */
  set?: string;
  /** The fit's residuals on the same points (reflFitResiduals.ts). Absent on
   *  a record written before residuals were stored. */
  residual?: (number | null)[];
  /** The measured R's uncertainty on the same points (error bars on the exported figure). Absent without dR. */
  dr?: (number | null)[];
  total: number;
}

/** One SLD profile as stored, `total` as above. */
export interface SavedSldProfile {
  spin: "+" | "-" | "+-" | "-+" | null;
  stack?: string;
  /** The sample, "S1".. (version 2 only). */
  set?: string;
  z: number[];
  sld: (number | null)[];
  total: number;
}

/** The fit's curves, so a saved fit can overlay and add them without
 *  re-running. Absent on records written before curves were stored. */
export interface SavedCurves {
  /** `substrate`: every profile is measured from the substrate surface (lib/reflDepth.ts). Absent: a record written before
   *  the convention, whose profiles run from the top of the stack; it is read through `displayCurves`, never rewritten. */
  frame?: "substrate";
  channels: SavedChannelCurve[];
  sld: SavedSldProfile[];
  /** Tilted or spin-flip fits only; absent on every other record. */
  magnetic?: SavedMagneticProfile[];
}

export interface ReflFitRecord {
  version: typeof REFL_FIT_RECORD_VERSION | typeof REFL_FIT_RECORD_VERSION_WS | typeof REFL_FIT_RECORD_VERSION_REPEAT;
  id: string;
  /** Ordinal among the fits of its datasets — the "#n" in names. */
  seq: number;
  fittedAt: string;
  request: {
    parameters: SavedParam[];
    channels: SavedChannel[];
    settings: FitDataSettings;
    /** The weighting the fit actually used (dR falls back to log). */
    weighting: Weighting;
    /** The graded layers the request named (absent: none). */
    graded?: GradedFitSpec[];
    /** The repeat groups the request named (version 3 only; absent: none). */
    repeats?: RepeatSpec[];
  };
  /** The layer model the parameter NAMES refer to (the Apply guard's basis). */
  /** `mixture`: the second stack and its starting share, when the fit was a mixture of two stacks (absent on older records). */
  model: {
    layers: ModelLayer[];
    radiation: Radiation;
    mixture?: { layers: ModelLayer[]; fraction: number };
    /** Version 2: the workspace model the fit ran from (`layers` is its primary sample's rows). */
    ws?: WsModel;
  };
  result: SavedFitResult;
  /** Absent on a record written before P2.2 slice 3's follow-up. */
  curves?: SavedCurves;
  /** The DREAM posterior summary (P2.2 slice 4): intervals, R-hat and draw
   *  counts, never the chains. Absent until "Estimate uncertainty" ran. */
  posterior?: SavedPosterior;
}

/** The result as stored: everything but the curves, plus the objective. */
export function savedResult(res: ReflFitResult): SavedFitResult {
  const { curves: _c, sld_profiles: _s, ...rest } = res;
  return { ...rest, objective: objectiveSummary(res) };
}

/** A new record id from the shared id sequence (BUG-020). `nextDatasetId`'s
 *  counter with the prefix swapped: a dedicated minter in store/idSeq.ts would
 *  be eager code the bundle budget has no room for. */
export function recordId(nextId: () => string): string {
  return nextId().replace(/^ds-/, "rfit-");
}

/** 32-bit FNV-1a over the channel exactly as sent (its label excepted, which
 *  follows a dataset rename, not its data), plus the point count. */
export function channelDigest(channel: object): string {
  const text = JSON.stringify(channel, (k, v: unknown) => (k === "label" ? undefined : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

// ── the stored (JSON-safe) form ─────────────────────────────────────────────
//
// The codec (the BUG-017 sentinels) and the read-side validators live in
// reflFitCodec.ts, shared with the posterior summary (reflPosterior.ts).

export { decodeNum, encodeNum } from "./reflFitCodec";

/** The record as it is stored on a dataset: a deep, JSON-safe copy whose
 *  non-finite numbers (and -0) are the BUG-017 sentinel strings. */
export function encodeRecord(record: ReflFitRecord): unknown {
  return encodeStored(record);
}

function decodeParam(v: unknown): SavedParam {
  if (!isObj(v)) throw new Bad("param");
  const expr = str(v.expr);
  return {
    name: need(str(v.name), "name"),
    value: need(num(v.value), "value"),
    vary: v.vary === true,
    min: expr === null ? need(num(v.min), "min") : (numOrNull(v.min) ?? null),
    max: expr === null ? need(num(v.max), "max") : (numOrNull(v.max) ?? null),
    tie: str(v.tie),
    ...(expr !== null ? { expr } : {}),
  };
}

function decodeChannel(v: unknown): SavedChannel {
  if (!isObj(v)) throw new Bad("channel");
  return {
    datasetId: need(str(v.datasetId), "datasetId"),
    rCol: need(index(v.rCol), "rCol"),
    drCol: needNullable(index(v.drCol), "drCol"),
    dqCol: needNullable(index(v.dqCol), "dqCol"),
    dqIsFwhm: v.dqIsFwhm === true,
    spin: oneOf<Spin>(v.spin, ["none", "+", "-", "+-", "-+"]),
    ...(numOrNull(v.qMin) != null ? { qMin: numOrNull(v.qMin) } : {}),
    ...(numOrNull(v.qMax) != null ? { qMax: numOrNull(v.qMax) } : {}),
    datasetName: str(v.datasetName) ?? "",
    rLabel: str(v.rLabel) ?? "",
    drLabel: str(v.drLabel),
    dqLabel: str(v.dqLabel),
    lambda: numOrNull(v.lambda) ?? null,
    digest: str(v.digest) ?? "",
    ...(str(v.sample) ? { sample: oneOf<SampleId>(v.sample, ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"]) } : {}),
  };
}

function decodeSettings(v: unknown): FitDataSettings {
  if (!isObj(v)) throw new Bad("settings");
  return {
    xKind: oneOf<XKind>(v.xKind, ["q", "qnm", "twotheta"]),
    lambda: numOrNull(v.lambda) ?? null,
    qMin: numOrNull(v.qMin) ?? null,
    qMax: numOrNull(v.qMax) ?? null,
    weighting: oneOf<Weighting>(v.weighting, ["dr", "log"]),
    resolution: num(v.resolution) ?? 0,
  };
}

function decodeLayer(v: unknown): ModelLayer {
  if (!isObj(v)) throw new Bad("layer");
  const layer: ModelLayer = {
    preset: str(v.preset) ?? "",
    thickness: need(num(v.thickness), "thickness"),
    roughness: need(num(v.roughness), "roughness"),
    sld: need(num(v.sld), "sld"),
  };
  const name = str(v.name);
  if (name) layer.name = name;
  const isld = num(v.isld);
  const msld = num(v.msld);
  const mangle = num(v.mangle);
  if (isld !== undefined) layer.isld = isld;
  if (msld !== undefined) layer.msld = msld;
  if (mangle !== undefined) layer.mangle = mangle;
  // Film-stack hand-off flags: dropping them would turn a flagged blank SLD into a plain 0.
  if (v.sldPending === true) layer.sldPending = true;
  if (v.fitRoughness === true) layer.fitRoughness = true;
  if (v.sldProbe === "xray" || v.sldProbe === "neutron") layer.sldProbe = v.sldProbe;
  // A bad graded profile fails the record: read as a slab, its knot names
  // would bind to nothing.
  if (v.graded !== undefined) {
    const g = v.graded;
    if (!isObj(g)) throw new Bad("graded");
    layer.graded = {
      knots: nums(g.knots),
      method: oneOf<SplineMethod>(g.method, SPLINE_METHODS),
      ...(g.isld !== undefined ? { isld: nums(g.isld) } : {}),
      ...(g.positions !== undefined ? { positions: nums(g.positions) } : {}),
    };
  }
  return layer;
}

function decodeGradedSpec(v: unknown): GradedFitSpec {
  if (!isObj(v)) throw new Bad("graded spec");
  return {
    layer: need(index(v.layer), "layer"),
    method: oneOf<SplineMethod>(v.method, SPLINE_METHODS),
    slices: need(index(v.slices), "slices"),
    ...(v.positions !== undefined ? { positions: nums(v.positions) } : {}),
  };
}

function decodeParamResult(v: unknown): ReflFitParamResult {
  if (!isObj(v)) throw new Bad("result param");
  return {
    name: need(str(v.name), "name"),
    value: need(num(v.value), "value"),
    // null stays null: "not reported" is not a number, and never becomes 0/NaN.
    stderr: numOrNull(v.stderr) ?? null,
    ...(numOrNull(v.stderr_unscaled) !== undefined ? { stderr_unscaled: numOrNull(v.stderr_unscaled) ?? null } : {}),
    vary: v.vary === true,
    tie: str(v.tie),
    at_bound: v.at_bound === true,
    ...(v.not_determined === true ? { not_determined: true } : {}),
    ...(v.derived === true ? { derived: true } : {}),
    ...(str(v.expr) ? { expr: str(v.expr) as string } : {}),
  };
}

function decodeResult(v: unknown): SavedFitResult {
  if (!isObj(v)) throw new Bad("result");
  const weighting = oneOf<Weighting>(v.weighting, ["dr", "log"]);
  const stat = (x: unknown): number | null => numOrNull(x) ?? null;
  const res = {
    parameters: list(v.parameters, decodeParamResult),
    free: list(v.free, (x) => need(str(x), "free")),
    correlation: Array.isArray(v.correlation) ? list(v.correlation, (row) => list(row, stat)) : [],
    chi2: stat(v.chi2),
    reduced_chi2: stat(v.reduced_chi2),
    sum_sq_log: stat(v.sum_sq_log),
    reduced_sum_sq_log: stat(v.reduced_sum_sq_log),
    n_points: need(num(v.n_points), "n_points"),
    n_free: need(num(v.n_free), "n_free"),
    success: v.success === true,
    message: str(v.message) ?? "",
    n_evaluations: num(v.n_evaluations) ?? 0,
    weighting,
    warnings: Array.isArray(v.warnings) ? v.warnings.filter((w): w is string => typeof w === "string") : [],
    ...decodeJudgement(v),
  };
  // The label is re-derived, never trusted from the file: only dR weighting
  // is a chi-square, and a hand-edited label must not say otherwise.
  return { ...res, objective: objectiveSummary(res) };
}

/** The stored second stack, or nothing (an older record, or one whose second stack is unreadable). */
function decodeMixture(v: unknown): { mixture?: { layers: ModelLayer[]; fraction: number } } {
  if (!isObj(v)) return {};
  try {
    const layers = list(v.layers, decodeLayer);
    const fraction = num(v.fraction);
    return layers.length >= 2 && fraction !== undefined && fraction >= 0 && fraction <= 1 ? { mixture: { layers, fraction } } : {};
  } catch (e) {
    if (e instanceof Bad) return {};
    throw e;
  }
}

/** Validate one stored record, or null when it is unusable (unknown version,
 *  missing fields, wrong types). Never throws. */
export function decodeRecord(v: unknown): ReflFitRecord | null {
  return decodeRecordUpTo(v, REFL_FIT_RECORD_VERSION_REPEAT);
}

/** `decodeRecord` for a reader that only knows versions up to `newestVersion` (a release that predates version 2 skips such a record). */
export function decodeRecordUpTo(v: unknown, newestVersion: number): ReflFitRecord | null {
  try {
    if (!isObj(v) || ![REFL_FIT_RECORD_VERSION, REFL_FIT_RECORD_VERSION_WS, REFL_FIT_RECORD_VERSION_REPEAT].includes(v.version as number) || (v.version as number) > newestVersion) return null;
    const req = v.request;
    const model = v.model;
    if (!isObj(req) || !isObj(model)) return null;
    const channels = list(req.channels, decodeChannel);
    const layers = list(model.layers, decodeLayer);
    if (channels.length === 0 || layers.length < 2) return null;
    const ws = v.version === REFL_FIT_RECORD_VERSION ? undefined : decodeWsModel(model.ws);
    const repeats = v.version === REFL_FIT_RECORD_VERSION_REPEAT ? list(req.repeats, decodeRepeatSpec) : undefined;
    if ((repeats && !repeats.length) || (ws && ws.data.length !== channels.length)) return null;
    const seq = num(v.seq);
    const curves = decodeCurves(v.curves);
    // Like the curves, a bad posterior costs the record its posterior only.
    const posterior = decodePosterior(v.posterior);
    return {
      ...(curves ? { curves } : {}),
      ...(posterior ? { posterior } : {}),
      version: v.version as 1 | 2 | 3,
      id: need(str(v.id), "id"),
      seq: seq !== undefined && Number.isInteger(seq) && seq > 0 ? seq : 1,
      fittedAt: str(v.fittedAt) ?? "",
      request: {
        parameters: list(req.parameters, decodeParam),
        channels,
        settings: decodeSettings(req.settings),
        weighting: oneOf<Weighting>(req.weighting, ["dr", "log"]),
        ...(req.graded !== undefined ? { graded: list(req.graded, decodeGradedSpec) } : {}),
        ...(repeats ? { repeats } : {}),
      },
      model: { layers, radiation: oneOf<Radiation>(model.radiation, ["xray", "neutron"]), ...decodeMixture(model.mixture), ...(ws ? { ws } : {}) },
      result: decodeResult(v.result),
    };
  } catch (e) {
    if (e instanceof Bad) return null;
    throw e;
  }
}

// Decoding is pure in the stored array, so cache by its identity: a render
// that did not change the dataset's history re-reads nothing.
const decoded = new WeakMap<readonly unknown[], ReflFitRecord[]>();

function decodeAll(stored: readonly unknown[] | undefined): ReflFitRecord[] {
  if (!Array.isArray(stored)) return [];
  let out = decoded.get(stored);
  if (!out) {
    out = stored.map(decodeRecord).filter((r): r is ReflFitRecord => r !== null);
    decoded.set(stored, out);
  }
  return out;
}

/** The dataset's usable fit records, newest first — only those whose channels
 *  name THIS dataset (a copy carrying another dataset's history shows none). */
export function recordsFor(ds: Dataset | undefined): ReflFitRecord[] {
  if (!ds) return [];
  return decodeAll(storedFits(ds)).filter((r) => r.request.channels.some((c) => c.datasetId === ds.id));
}

/** The distinct dataset ids a record is attached to, in channel order. */
export function recordDatasetIds(record: Pick<ReflFitRecord, "request">): string[] {
  return [...new Set(record.request.channels.map((c) => c.datasetId))];
}

/** The stored history array, or none: a hand-edited `.dwk` can carry any
 *  JSON value here (`{"0":1}`, a string), and the eager parser passes it
 *  through verbatim, so every reader goes through this. */
export function storedFits(ds: Pick<Dataset, "reflFits">): readonly unknown[] {
  return Array.isArray(ds.reflFits) ? ds.reflFits : [];
}

/** The next "#n" for a fit on these datasets: one past the highest number
 *  any library dataset still carries for them — a stored record, or a fit
 *  curve's `metadata.reflFit` — so a number that is still visible anywhere
 *  is never handed out twice. */
export function nextSeq(datasets: readonly Dataset[], ids: readonly string[]): number {
  let max = 0;
  for (const d of datasets) {
    if (ids.includes(d.id)) for (const r of recordsFor(d)) max = Math.max(max, r.seq);
    const prov = d.data.metadata?.reflFit as { seq?: unknown; sourceIds?: unknown } | undefined;
    if (prov && typeof prov.seq === "number" && Array.isArray(prov.sourceIds) && prov.sourceIds.some((s) => ids.includes(s as string))) {
      max = Math.max(max, prov.seq);
    }
  }
  return max + 1;
}

/** Is `record` known to be GONE from the library — at least one of its
 *  datasets is present and none of those holds it (an undo removed it)? A
 *  record whose datasets were all deleted is "unknown", not gone. */
export function recordGone(record: ReflFitRecord, datasets: readonly Dataset[]): boolean {
  const ids = recordDatasetIds(record);
  const present = datasets.filter((d) => ids.includes(d.id));
  return present.length > 0 && !present.some((d) => recordsFor(d).some((r) => r.id === record.id));
}

/** A stored record without its curves; the same object when it has none.
 *  Never mutates: an undo snapshot may still hold the original. */
function withoutCurves(stored: unknown): unknown {
  if (!isObj(stored) || !("curves" in stored)) return stored;
  const { curves: _dropped, ...rest } = stored;
  return rest;
}

/** `datasets` with `record` put at the head of each of its datasets' history
 *  (trimmed to HISTORY_LIMIT; curves kept on the newest CURVE_HISTORY_LIMIT
 *  only). The SAME array when none of them exists. */
export function withFitRecord(datasets: Dataset[], record: ReflFitRecord): Dataset[] {
  const ids = recordDatasetIds(record);
  if (!datasets.some((d) => ids.includes(d.id))) return datasets;
  const stored = encodeRecord(record);
  return datasets.map((d) => {
    if (!ids.includes(d.id)) return d;
    const next = [stored, ...storedFits(d)].slice(0, HISTORY_LIMIT);
    return { ...d, reflFits: next.map((r, i) => (i < CURVE_HISTORY_LIMIT ? r : withoutCurves(r))) };
  });
}

/** `datasets` with `posterior` attached to every stored copy of the record
 *  `recordId` (replacing an earlier one). The SAME array when no dataset
 *  holds that record. Never mutates: an undo snapshot may hold the original. */
export function withPosterior(datasets: Dataset[], recordId: string, posterior: SavedPosterior): Dataset[] {
  const stored = encodeStored(posterior);
  let hit = false;
  const next = datasets.map((d) => {
    const fits = storedFits(d);
    if (!fits.some((r) => isObj(r) && r.id === recordId)) return d;
    hit = true;
    return { ...d, reflFits: fits.map((r) => (isObj(r) && r.id === recordId ? { ...r, posterior: stored } : r)) };
  });
  return hit ? next : datasets;
}
