// Batch peak integration — the pure half (ORIGIN_GAP_PLAN #35's UI). No React,
// no store, no fetch.
//
// CHANNELS. The batch integrates the X/Y the plot shows on the active dataset
// (its X column + primary Y), matched in every other dataset BY COLUMN NAME,
// as the Peak analyzer batch does. A dataset without that column is an error
// row naming it — never a guess at another column (fail closed).
//
// GRIDS. Datasets measured on one grid go up with a single shared `x`, the
// only form the route can align (alignment shifts by whole samples). Datasets
// on different grids go up with their OWN x each (`xs`): the backend
// integrates each on its own points, so nothing is resampled.
//
// THE TREND. The derived dataset is one row per integrated dataset: x is a
// chosen metadata field (temperature, field, …; "300 K" parses to 300 with
// unit K) or the dataset order, and each window contributes Area / Centroid /
// FWHM columns. Provenance — windows, baseline, alignment, channels, the
// field, every source and every skipped one — is `metadata.peakIntegrateBatch`,
// the same shape of record the Peak analyzer batch keeps in `peakBatch`.

import { xUnitOf } from "../../../lib/errorRoles";
import { directionField, type PeakDirection } from "../../../lib/peakDirection";
import { bindChannels, bindX } from "../../../lib/channelBind";
import type { MatchBy } from "../../../lib/columnMatch";
import { ownXChannels, type OwnXChannels } from "../../../lib/ownXChannels";
import { dropGapRows } from "../../../lib/api/finitePairs";
import type { IntegrateBatchRequest, IntegrateBatchResponse } from "../../../lib/api/peaks";
import { parseQuantity } from "../../../lib/metadataCleanup";
import { metaValue, pathLabel, type MetaPath } from "../../../lib/metadataKeys";
import type { InputX } from "../../../lib/resultInputsRecord";
import { measuredCut } from "../../../lib/measuredCut";
import { analysisData, excludedSet, filteredOutSet } from "../../../lib/rowstate";
import type { DataStruct, Dataset } from "../../../lib/types";
import { csvTextCell } from "../../../lib/csvCell";
import { wholeSheetRowsRefusal } from "../../../lib/curveRowsGate";

export interface IntegrateWindow {
  lo: number;
  hi: number;
}

// 12 significant digits: drops binary noise (1 - 0.8 = 0.19999999999999996)
// from an editable field while keeping far more precision than any x axis.
const tidy = (v: number): number => Number(v.toPrecision(12));

/** Windows as center ± FWHM of each usable peak, in x order. */
export function windowsFromPeaks(peaks: readonly { center: number; fwhm: number }[]): IntegrateWindow[] {
  return peaks
    .filter((p) => Number.isFinite(p.center) && Number.isFinite(p.fwhm) && p.fwhm > 0)
    .map((p) => ({ lo: tidy(p.center - p.fwhm), hi: tidy(p.center + p.fwhm) }))
    .sort((a, b) => a.lo - b.lo);
}

/** Why these windows cannot be sent, or null. */
export function windowsProblem(windows: readonly IntegrateWindow[]): string | null {
  if (windows.length === 0) return "add at least one integration window";
  const bad = windows.findIndex((w) => !(Number.isFinite(w.lo) && Number.isFinite(w.hi) && w.lo < w.hi));
  return bad < 0 ? null : `window ${bad + 1}: low must be a number below high`;
}

/** Which columns the batch integrates: names (null x = the row axis) plus the active dataset's
 *  indices, preferred while the name still matches (the Y's OWN X). */
export type IntegrateChannels = OwnXChannels;
export { ownXChannels as integrateChannels };

/** `ds`'s analysis rows (exclusions and filters honoured) on the batch
 *  channels, gap rows dropped. Throws an Error saying why when impossible. */
export function seriesFor(ds: Dataset, ch: IntegrateChannels, matchBy: MatchBy = "name"): { x: number[]; y: number[]; gaps: number; notes: string[] } {
  const data = analysisData(ds);
  if (!data) throw new Error("no data");
  const bound = bindChannels(data, ds.id, ch, matchBy); // name (or position) AND unit, like every multi-sheet path
  if ("refusal" in bound) throw new Error(bound.refusal);
  const { yi } = bound;
  const limited = wholeSheetRowsRefusal(ds.id, yi, ds.data.time.length); // the plot's own limited curve (lib/curveRows.ts)
  if (limited) throw new Error(limited);
  const measured = measuredCut(ds, data, [bound.xi, yi]); // a SIMS element: its own measured rows only
  const read = measured.data;
  let x = read.time;
  if (bound.xi !== null) {
    const xi = bound.xi;
    x = read.values.map((row) => row[xi]);
  }
  const pairs = dropGapRows(x, read.values.map((row) => row[yi]));
  if (pairs.x.length === 0) throw new Error("no finite X/Y pairs");
  return { x: pairs.x, y: pairs.y, gaps: pairs.n - pairs.keep.length, notes: bound.notes };
}

/** The Y column `seriesFor` reads in `ds` (by name, like the series itself), or null. */
export function seriesYKey(ds: Dataset, ch: IntegrateChannels, matchBy: MatchBy = "name"): number | null {
  const data = analysisData(ds);
  const b = data ? bindChannels(data, ds.id, ch, matchBy) : null;
  return !b || "refusal" in b ? null : b.yi;
}

/** The X column `seriesFor` reads in `ds` (resolved by name, like the series itself):
 *  null = the time axis, undefined when the channel cannot be found (no range recorded). */
export function seriesXKey(ds: Dataset, ch: IntegrateChannels, matchBy: MatchBy = "name"): InputX {
  if (ch.xLabel === null) return null;
  const data = analysisData(ds);
  const b = data ? bindX(data, ds.id, ch, matchBy) : null;
  return !b || "refusal" in b || b.xi === null ? undefined : b.xi;
}

/** The units of the columns `seriesFor` reads in `ds` ("" when unrecorded). */
export function seriesUnits(ds: Dataset, ch: IntegrateChannels, matchBy: MatchBy = "name"): { x: string; y: string } {
  const xi = seriesXKey(ds, ch, matchBy);
  const yi = seriesYKey(ds, ch, matchBy);
  return {
    x: xi === null ? xUnitOf(ds.data.metadata) : xi === undefined ? "" : (ds.data.units[xi] ?? ""),
    y: yi === null ? "" : (ds.data.units[yi] ?? ""),
  };
}

/** True when every x array is the same grid, point for point. */
export function sameGrid(xs: readonly (readonly number[])[]): boolean {
  const [first, ...rest] = xs;
  return !!first && rest.every((x) => x.length === first.length && x.every((v, i) => v === first[i]));
}

export function batchBody(
  series: readonly { name: string; x: number[]; y: number[] }[],
  windows: readonly IntegrateWindow[],
  opts: { baseline: "linear" | "none" | "tangent"; align: boolean; direction?: PeakDirection },
): IntegrateBatchRequest {
  const shared = sameGrid(series.map((s) => s.x));
  return {
    ...(shared ? { x: series[0]?.x ?? [] } : { xs: series.map((s) => s.x) }),
    spectra: series.map((s) => s.y),
    regions: windows.map((w) => [w.lo, w.hi]),
    baseline: opts.baseline,
    align: opts.align,
    labels: series.map((s) => s.name),
    ...directionField(opts.direction ?? "up"),
  };
}

/** The batch with every dataset integrated the way ITS OWN Y column points (a transmittance as dips, an
 *  absorbance as peaks): one request per direction, the rows put back in the picked order. */
export async function integrateByDirection(
  series: readonly { name: string; x: number[]; y: number[]; direction: PeakDirection }[],
  windows: readonly IntegrateWindow[],
  opts: { baseline: "linear" | "none" | "tangent"; align: boolean },
  send: (body: IntegrateBatchRequest) => Promise<IntegrateBatchResponse>,
): Promise<IntegrateBatchResponse> {
  const dirs = [...new Set(series.map((s) => s.direction))];
  if (dirs.length <= 1) return send(batchBody(series, windows, { ...opts, direction: dirs[0] ?? "up" }));
  if (opts.align) throw new Error("alignment needs every dataset to point the same way (some are dips, some peaks): turn Align off");
  const parts = await Promise.all(dirs.map((d) => {
    const members = series.filter((s) => s.direction === d);
    return send(batchBody(members, windows, { ...opts, direction: d })).then((res) => ({ members, res }));
  }));
  const results = series.map((s) => {
    const part = parts.find((p) => p.members.includes(s))!;
    return { ...part.res.results[part.members.indexOf(s)]!, index: series.indexOf(s) };
  });
  return { ...parts[0]!.res, n_spectra: series.length, aligned: false, results, n_failed: results.filter((r) => !r.ok).length };
}

/** A picked dataset's client-side outcome, in the picked order. The ok ones
 *  were sent, in this order, as the request's spectra. */
export type SourceOutcome =
  | { datasetId: string; name: string; ok: true; /** what was not compared (channels recorded without units) */ note?: string;
      /** which way its peaks were read */ direction?: PeakDirection;
      /** Per window: the rows inside it that were left out (hand-excluded, filtered out). */ leftOut?: readonly WindowLeftOut[] }
  | { datasetId: string; name: string; ok: false; error: string };

export interface WindowLeftOut { excluded: number; filtered: number }

/** Per window, how many of `ds`'s rows inside it the analysis view leaves out, read on the
 *  batch X channel of the WHOLE sheet. Empty when nothing is left out or the X cannot be read. */
export function windowsLeftOut(ds: Dataset, ch: IntegrateChannels, windows: readonly IntegrateWindow[], matchBy: MatchBy = "name"): WindowLeftOut[] {
  const none = windows.map(() => ({ excluded: 0, filtered: 0 }));
  const hand = excludedSet(ds);
  const filt = filteredOutSet(ds);
  if (hand.size + filt.size === 0) return none;
  const bound = bindX(ds.data, ds.id, ch, matchBy);
  if ("refusal" in bound) return none;
  const xi = bound.xi;
  const xOf = (row: number): number => (xi === null ? ds.data.time[row] : ds.data.values[row]?.[xi] ?? Number.NaN);
  return windows.map((w) => {
    const inside = (row: number) => xOf(row) >= w.lo && xOf(row) <= w.hi;
    return { excluded: [...hand].filter(inside).length, filtered: [...filt].filter((r) => !hand.has(r) && inside(r)).length };
  });
}

/** The reason one window of one dataset could not be integrated, in the user's words. */
function windowReason(k: number, w: IntegrateWindow, p: { error?: string; n_points?: number }, left: WindowLeftOut | undefined): string {
  const head = `window ${k + 1} [${w.lo}, ${w.hi}]`;
  if (p.n_points !== 0) return p.error ?? `${head}: integration failed`;
  const parts = [left?.filtered ? `${left.filtered.toLocaleString()} rows filtered out` : "", left?.excluded ? `${left.excluded.toLocaleString()} excluded` : ""].filter(Boolean);
  return parts.length ? `${head}: no kept points (${parts.join(", ")})` : `${head}: no points in the window`;
}

export interface BatchIntegrateRow {
  dataset: string;
  datasetId: string;
  /** 1-based window number. */
  window: number;
  lo: number;
  hi: number;
  status: "ok" | "error";
  error: string | null;
  /** Said beside an ok row: what was not compared. */
  note?: string | null;
  area: number | null;
  areaPct: number | null;
  centroid: number | null;
  fwhm: number | null;
  height: number | null;
  shiftX: number | null;
}

const fin = (v: number | null | undefined): number | null => (v == null || !Number.isFinite(v) ? null : v);

/** One row per (dataset, window), every picked dataset kept in order. A window that could not
 *  be integrated fails ALONE: its row says why, the dataset's other windows keep their numbers. */
export function batchIntegrateRows(
  outcomes: readonly SourceOutcome[],
  res: IntegrateBatchResponse | null,
  windows: readonly IntegrateWindow[],
): BatchIntegrateRow[] {
  let sent = 0;
  return outcomes.flatMap((o) => {
    const row = o.ok ? res?.results[sent++] : undefined;
    // Why the WHOLE dataset has no numbers (not read, no result, or a failure with no per-window answer).
    const whole = !o.ok ? o.error : !row ? "no result was returned" : !row.ok && !row.peaks ? (row.error ?? "integration failed") : null;
    return windows.map((w, k): BatchIntegrateRow => {
      const p = whole === null ? row?.peaks?.[k] : undefined;
      const error = whole ?? (p === undefined || p.ok === false ? windowReason(k, w, p ?? {}, o.ok ? o.leftOut?.[k] : undefined) : null);
      return {
        dataset: o.name, datasetId: o.datasetId, window: k + 1, lo: w.lo, hi: w.hi,
        status: error === null ? "ok" : "error", error,
        note: error === null && o.ok ? [o.note, row?.aligned === false ? row.align_note : null].filter(Boolean).join("; ") || null : null,
        area: error === null ? fin(p?.area) : null, areaPct: error === null ? fin(p?.area_pct) : null,
        centroid: error === null ? fin(p?.centroid) : null, fwhm: error === null ? fin(p?.fwhm) : null,
        height: error === null ? fin(p?.height) : null, shiftX: error === null && row?.aligned !== false ? fin(row?.shift_x) : null,
      };
    });
  });
}

const q = csvTextCell; // text cells are file-derived: formula-neutralized (OWASP)
const num = (v: number | null): string => (v === null ? "" : String(v));

/** RFC 4180 CSV of the result rows, in order; missing numbers are empty. */
export function batchIntegrateCsv(rows: readonly BatchIntegrateRow[]): string {
  const header = "dataset,window,lo,hi,status,area,area_pct,centroid,fwhm,height,shift_x,error";
  const lines = rows.map((r) => [
    q(r.dataset), r.window, r.lo, r.hi, r.status, num(r.area), num(r.areaPct), num(r.centroid),
    num(r.fwhm), num(r.height), num(r.shiftX), q(r.error ?? ""),
  ].join(","));
  return [header, ...lines].join("\n");
}

export interface TrendProvenance {
  baseline: string;
  aligned: boolean;
  channels: { x: string | null; y: string };
  /** The integrated columns' units (all sources are matched on them). */
  units?: { x: string; y: string };
  /** How other sheets were bound to the channels ("name" by default, or "position"). */
  matchBy?: MatchBy;
  /** The Peaks panel's "Peaks point" the batch ran under; each source's own direction is in `sources`. */
  point?: "auto" | "up" | "down";
  ranAt: string;
}

/** Units of one window's Area / Centroid / FWHM columns. */
function windowUnits(u: TrendProvenance["units"]): string[] {
  const x = u?.x ?? "", y = u?.y ?? "";
  return [x && y ? `${y}·${x}` : "", x, x];
}

/** The trend as a library DataStruct: one row per integrated dataset, x the
 *  metadata field at `field` (or the dataset order when null), Area /
 *  Centroid / FWHM per window. `skipped` names every dataset left out, and
 *  why; it is recorded in the provenance too. */
export function trendStruct(
  rows: readonly BatchIntegrateRow[],
  windows: readonly IntegrateWindow[],
  outcomes: readonly SourceOutcome[],
  metaOf: ReadonlyMap<string, Record<string, unknown>>,
  field: MetaPath | null,
  prov: TrendProvenance,
): { data: DataStruct; skipped: string[] } {
  const skipped: string[] = [];
  const units = new Set<string>();
  const points: { x: number; name: string; cells: number[] }[] = [];
  outcomes.forEach((o, k) => {
    const mine = rows.filter((r) => r.datasetId === o.datasetId);
    if (!o.ok || mine.some((r) => r.status !== "ok")) {
      skipped.push(`${o.name}: ${mine.find((r) => r.error)?.error ?? "not integrated"}`);
      return;
    }
    let x = k + 1;
    if (field) {
      const v = metaValue(metaOf.get(o.datasetId), field);
      const parsed = v === undefined ? null : parseQuantity(v);
      if (!parsed || "error" in parsed) {
        skipped.push(`${o.name}: no numeric ${pathLabel(field)}`);
        return;
      }
      x = parsed.n;
      if (parsed.unit) units.add(parsed.unit); // a bare number takes the others' unit
    }
    const cells = mine.flatMap((r) => [r.area, r.centroid, r.fwhm].map((v) => v ?? Number.NaN));
    points.push({ x, name: o.name, cells });
  });
  points.sort((a, b) => a.x - b.x);
  const span = (w: IntegrateWindow) => `${w.lo}–${w.hi}`;
  const labels = windows.flatMap((w) => [`Area ${span(w)}`, `Centroid ${span(w)}`, `FWHM ${span(w)}`]);
  return {
    skipped,
    data: {
      time: points.map((p) => p.x),
      values: points.map((p) => p.cells),
      labels,
      units: windows.flatMap(() => windowUnits(prov.units)),
      metadata: {
        source: "peak-batch-integrate",
        x_column_name: field ? pathLabel(field) : "Dataset #",
        x_column_unit: units.size === 1 ? [...units][0] : "",
        text_columns: { Dataset: points.map((p) => p.name) },
        peakIntegrateBatch: {
          windows: windows.map((w) => [w.lo, w.hi]),
          baseline: prov.baseline,
          aligned: prov.aligned,
          channels: prov.channels,
          matchBy: prov.matchBy ?? "name",
          xField: field,
          point: prov.point ?? "auto",
          sources: outcomes.map((o) => ({ id: o.datasetId, name: o.name, ...(o.ok && o.direction ? { direction: o.direction } : {}) })),
          skipped,
          ranAt: prov.ranAt,
        },
      },
    },
  };
}
