// A LIVE multi-dataset graph (origin gap audit 2 #1).
//
// "Plot selected together" used to copy its sources into a frozen `overlay
// (N)` dataset: editing a source cell, masking a row or re-importing never
// reached the graph. A linked graph keeps the per-curve references instead --
// `Dataset.linkedCurves`, one (datasetId, xKey, yKey, label) per curve -- and
// its `data` is only a cache, re-assembled from the live sources whenever one
// changes (store/linkedCurvesSync.ts). Every window, figure document, export
// and .dwk binds to the graph dataset exactly as to any other, so none of
// them needed a second, multi-source code path.
//
// Layout is the segment concatenation lib/originOverlay.ts and
// lib/perSeriesX.ts render: one block of rows per distinct (source, X), in
// first-curve order; a curve's column holds values only inside its own block
// (NaN elsewhere); never a sorted X union, so a hysteresis loop keeps its row
// order. A MASK lives on the source point, never on a graph row (gap audit
// 3 N2 review): the graph's `excludedRows` is only the projection of its
// sources' dropped rows (`linkedGraphMask`), so a source row insert, delete or
// sort -- which already carries the source's own marks -- carries the graph's
// too, and a deleted masked row takes its mask with it. A mask set on the
// graph is routed to its sources (store/linkedCurvesSync.ts). A curve whose source is gone (deleted) or
// whose Y column no longer exists keeps its column, empty -- the graph never
// rebinds it to another dataset or column (fail closed).
//
// Pure; loaded only by the lazy graph actions and the sync watcher.

import { effectiveDesignations } from "./columnmeta";
import { errorRoleViewDefaults } from "./errorbars";
import { curveErrorCols } from "./linkedCurvesErrors";
import { hasFiniteValue } from "./ownXSeries";
import { curveX } from "./perSeriesX";
import type { CurveSource } from "./measurementSlots";
import { droppedRows } from "./rowstate";
import { sharedAxisTitle } from "./sharedAxisTitle";
import { overlayXTitle } from "./overlayXTitle";
import type { Dataset, DataStruct, LinkedCurve } from "./types";

/** The display name (and unit) of a source's X column. */
function xQuantity(ds: Dataset, xKey: number | null): [string, string] {
  const m = ds.data.metadata ?? {};
  if (xKey === null) return [String(m.x_column_long || m.x_column_name || "x"), String(m.x_column_unit ?? "")];
  return [ds.data.labels[xKey] ?? `col ${xKey + 1}`, ds.data.units[xKey] ?? ""];
}

/** A dataset name without its data-file extension ("MH_010K.csv" ->
 *  "MH_010K"). Only a known extension counts, so "Sample 1.5" and "S1.MT"
 *  keep their whole names. */
const DATA_EXT = /\.(csv|tsv|txt|dat|asc|prn|xy|xye|xrdml|raw|ras|brml|uxd|spc|jdx|dx|xls|xlsx|ods|json|opj|opju|nxs|h5|hdf5)$/i;
function stem(name: string): string {
  return name.replace(DATA_EXT, "");
}

/** A curve's legend text: derived from the source's CURRENT name when the
 *  curve carries `labelFrom` (so a rename follows), else the stored label.
 *  `name` is the source name as the legend shows it (UX8-C: the stem). */
function curveLabel(c: LinkedCurve, ds: Dataset | undefined, name: (ds: Dataset) => string): string {
  if (!ds || !c.labelFrom) return c.label;
  if (c.labelFrom === "name") return name(ds);
  const col = ds.data.labels[c.yKey];
  return col === undefined ? c.label : `${name(ds)}: ${col}`;
}

/** Every curve's legend text. UX8-C: a source name loses its file extension
 *  ("MH_010K", not "MH_010K.csv"), unless two curves would then read the
 *  same, when they keep the full names (a column label must stay unique). */
function curveLabels(curves: readonly LinkedCurve[], byId: ReadonlyMap<string, Dataset>): string[] {
  const short = curves.map((c) => curveLabel(c, byId.get(c.datasetId), (ds) => stem(ds.name)));
  if (new Set(short).size === short.length) return short;
  return curves.map((c) => curveLabel(c, byId.get(c.datasetId), (ds) => ds.name));
}

/** Whether every curve's source column has one and the same non-empty unit.
 *  The columns keep that unit (worksheet, CSV, fits); the graph is only
 *  FLAGGED (`legend_unit_on_axis`) so its on-screen legend reads "MH_010K"
 *  rather than "MH_010K (emu)" -- the unit is on the Y title ("Moment (emu)",
 *  `linkedGraphYTitle`). See lib/legendUnitOnAxis.ts. */
function oneSharedUnit(units: readonly (string | undefined)[]): boolean {
  const known = units.filter((u): u is string => u !== undefined);
  return known.length > 0 && known[0] !== "" && known.every((u) => u === known[0]);
}

/** What a curve's source says about it (its dataset, its file name, its own column label and declared polarization), or null when the
 *  source is gone: which curves are cross sections of ONE measurement is read from this, never from the legend text. */
function sourceOf(c: LinkedCurve, ds: Dataset | undefined): CurveSource | null {
  if (!ds) return null;
  const pol = ds.data.metadata?.polarization;
  return { src: ds.id, name: ds.name, label: ds.data.labels[c.yKey] ?? "", ...(typeof pol === "string" ? { pol } : {}) };
}

/** The graph's DataStruct for `curves` over the CURRENT `datasets`. `previous`
 *  (the graph's data being replaced) lends it the presentation-only metadata
 *  a user declared on the graph itself (confirmed error pairings), which a
 *  rebuild must not drop. */
export function assembleLinkedCurves(
  curves: readonly LinkedCurve[],
  datasets: readonly Dataset[],
  previous?: DataStruct,
): DataStruct {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const blocks: { ds: Dataset; xKey: number | null; start: number; cols: { col: number; yKey: number; errKey: number | null }[] }[] = [];
  const blockOf = new Map<string, number>();
  let total = 0;
  // Each curve carries the proven symmetric Y error of its source curve in a column after the curves (lib/linkedCurvesErrors.ts).
  const errCols = curveErrorCols(curves, byId);
  const withErrors = errCols.some((e) => e !== null);
  const width = curves.length * (withErrors ? 2 : 1);
  const curveBlock = curves.map((c, col) => {
    const ds = byId.get(c.datasetId);
    const srcWidth = ds?.data.labels.length ?? 0;
    if (!ds || c.yKey < 0 || c.yKey >= srcWidth || (c.xKey !== null && (c.xKey < 0 || c.xKey >= srcWidth))) return -1;
    const key = `${c.datasetId}#${c.xKey}`;
    let bi = blockOf.get(key);
    if (bi === undefined) {
      bi = blocks.length;
      blockOf.set(key, bi);
      blocks.push({ ds, xKey: c.xKey, start: total, cols: [] });
      total += ds.data.time.length;
    }
    blocks[bi].cols.push({ col, yKey: c.yKey, errKey: errCols[col] });
    return bi;
  });
  // One row per block row (never per curve); each block writes only its own
  // curves' cells, reading each source row once.
  const time = new Array<number>(total).fill(NaN);
  const values = new Array<number[]>(total);
  const blank = new Array<number>(width).fill(NaN);
  for (const b of blocks) {
    const src = b.ds.data;
    for (let r = 0; r < src.time.length; r++) {
      const srcRow = src.values[r];
      const row = blank.slice();
      time[b.start + r] = b.xKey === null ? src.time[r] : (srcRow?.[b.xKey] ?? NaN);
      for (const { col, yKey, errKey } of b.cols) {
        row[col] = srcRow?.[yKey] ?? NaN;
        if (errKey !== null) row[curves.length + col] = srcRow?.[errKey] ?? NaN;
      }
      values[b.start + r] = row;
    }
  }
  // One X axis: name every distinct X quantity ("2-Theta (deg)"; "T (K) / H (Oe)").
  const xs = new Map(blocks.map((b) => xQuantity(b.ds, b.xKey)).map(([n, u]) => [`${n}\0${u}`, [n, u] as const]));
  const pairs = [...xs.values()];
  const [xName, xUnit] = overlayXTitle(pairs);
  // A column is named by its curve label (which dataset; unique, so the
  // backend's DataStruct never renames a repeat to "Value (2)"); the source
  // QUANTITY is the column's Comment in the worksheet.
  const src = (i: number) => (curveBlock[i] < 0 ? undefined : byId.get(curves[i].datasetId)!.data);
  const names = curves.map((_, i) => `c${i}`);
  const labels = curveLabels(curves, byId);
  const declared = previous?.metadata?.error_roles;
  const units = curves.map((c, i) => src(i)?.units[c.yKey]);
  const unitCells = units.map((u) => u ?? "");
  // Every curve the user put in the graph is drawn: the "this column is too sparse to co-plot"
  // default (plotdata.defaultDenseChannels, 10 % of the densest) is for a wide instrument table
  // and would silently drop a 10-point dataset overlaid on a 1000-point one.
  const drawn = curves.flatMap((_, i) => (curveBlock[i] < 0 ? [] : [i]));
  return {
    time,
    values,
    labels: withErrors ? [...labels, ...labels.map((l) => `${l} error`)] : labels,
    units: withErrors ? [...unitCells, ...unitCells] : unitCells,
    metadata: {
      source_format: "linked-graph",
      ...(drawn.length > 0 ? { default_value_channels: drawn } : {}),
      x_column_name: xName || "x",
      x_column_long: xName,
      x_column_unit: xUnit,
      // Drawn high-to-low only when EVERY source's own X is (an IR overlay): one axis cannot run both ways.
      ...(blocks.length > 0 && blocks.every((b) => b.xKey === null && b.ds.data.metadata?.x_reversed === true) ? { x_reversed: true } : {}),
      origin_column_names: withErrors ? [...names, ...names.map((n) => `${n}e`)] : names,
      curve_sources: curves.map((c, i) => sourceOf(c, curveBlock[i] < 0 ? undefined : byId.get(c.datasetId))), // who each curve really is, for lib/measurementSlots.ts
      column_comments: {
        ...Object.fromEntries(curves.map((c, i) => [names[i], src(i)?.labels[c.yKey] ?? "(missing)"])),
        ...(withErrors ? Object.fromEntries(curves.map((_, i) => [`${names[i]}e`, `error of ${labels[i]}`])) : {}),
      },
      ...(oneSharedUnit(units) ? { legend_unit_on_axis: true } : {}),
      ...(declared !== undefined ? { error_roles: declared } : {}),
    },
  };
}

/** The source point each graph row draws, in the assembly's block layout:
 *  one block of rows per distinct (source, X), in first-curve order. */
export function linkedRowSources(curves: readonly LinkedCurve[], datasets: readonly Dataset[]): { id: string; row: number }[] {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const out: { id: string; row: number }[] = [];
  for (const c of curves) {
    const ds = byId.get(c.datasetId);
    const width = ds?.data.labels.length ?? 0;
    if (!ds || c.yKey < 0 || c.yKey >= width || (c.xKey !== null && (c.xKey < 0 || c.xKey >= width))) continue;
    const key = `${c.datasetId}#${c.xKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (let r = 0; r < ds.data.time.length; r++) out.push({ id: ds.id, row: r });
  }
  return out;
}

/** The graph's masked rows: those whose source point is dropped there
 *  (excluded or filtered out). Undefined when none. */
export function linkedGraphMask(curves: readonly LinkedCurve[], datasets: readonly Dataset[]): number[] | undefined {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const dropped = new Map<string, Set<number>>();
  const rows = linkedRowSources(curves, datasets).flatMap((p, r) => {
    let set = dropped.get(p.id);
    if (!set) dropped.set(p.id, (set = droppedRows(byId.get(p.id))));
    return set.has(p.row) ? [r] : [];
  });
  return rows.length ? rows : undefined;
}

/** Does `fromId` draw (directly, or through other graphs) from `targetId`?
 *  True for `fromId === targetId`. Used to refuse a curve that would close a
 *  graph <-> graph cycle. */
export function linkedGraphReaches(datasets: readonly Dataset[], fromId: string, targetId: string): boolean {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const stack = [fromId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === targetId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const c of byId.get(id)?.linkedCurves ?? []) stack.push(c.datasetId);
  }
  return false;
}

/** The graph's Y title over its sources' QUANTITIES ("Moment (emu)"; mixed:
 *  "R (ohm) / V (V)"). Its columns are named by curve (which dataset), so the
 *  auto title would otherwise list dataset names instead of what is plotted.
 *  `y2Keys`: the curves on the right axis (a graph's curve i is its column i);
 *  they are that axis' to name, never this left title's. */
export function linkedGraphYTitle(curves: readonly LinkedCurve[], datasets: readonly Dataset[], y2Keys?: readonly number[] | null): string {
  const byId = new Map(datasets.map((d) => [d.id, d.data]));
  const series = curves.flatMap((c, i) => {
    if (y2Keys?.includes(i)) return [];
    const src = byId.get(c.datasetId);
    const label = src?.labels[c.yKey];
    return src && label !== undefined ? [{ label, unit: src.units[c.yKey] ?? "" }] : [];
  });
  return sharedAxisTitle(series, false, 2) ?? ""; // unit groups past two end in "…"
}

/** One curve per dataset (its default X against `yKey`), labelled by dataset name. */
export function curvesFor(datasets: readonly Dataset[], yKeyOf: (ds: Dataset) => number | null): LinkedCurve[] {
  return datasets.flatMap((ds) => {
    const yKey = yKeyOf(ds);
    return yKey === null ? [] : [{ datasetId: ds.id, xKey: null, yKey, label: ds.name, labelFrom: "name" as const }];
  });
}

/** The curves "Plot together" draws for each dataset, honouring column
 *  designations: a sheet with columns designated Y contributes every one of
 *  them, each against its OWN X (the nearest preceding X, lib/perSeriesX.ts),
 *  named "sheet: column"; a sheet with none contributes `primaryOf` -- unless
 *  that is a designated X/error/label column, then its first plain channel --
 *  named by the sheet. A sheet with nothing plottable contributes nothing. */
export function curvesForDatasets(datasets: readonly Dataset[], primaryOf: (ds: Dataset) => number | null): LinkedCurve[] {
  return datasets.flatMap((ds): LinkedCurve[] => {
    const n = ds.data.labels.length;
    const des = effectiveDesignations(ds.data, ds.columnDesignations).slice(0, n);
    const own = curveX(ds, null);
    // Any designation means the user (or the Origin book) laid the sheet out:
    // every curve channel (a Y, or an undesignated one -- never an X, error or
    // label column) is drawn against its own X.
    // Not an error column (a role, a designation or an `error_channels` hint:
    // it draws as a bar on its target) and not a spare column with no value.
    const errorCols = new Set(errorRoleViewDefaults(ds).hiddenChannels);
    const ys = des.some((d) => d === "X" || d === "Y")
      ? own.flatMap((x, c) => (x === undefined || errorCols.has(c) || !hasFiniteValue(ds.data.values, c) ? [] : [c]))
      : [];
    if (ys.length > 0) {
      return ys.map((c) => ({
        datasetId: ds.id,
        xKey: own[c] ?? null,
        yKey: c,
        label: `${ds.name}: ${ds.data.labels[c] ?? ""}`,
        labelFrom: "nameCol" as const,
      }));
    }
    const plainChannels = Array.from({ length: n }, (_, c) => c).filter((c) => des[c] === undefined);
    const primary = primaryOf(ds);
    const yKey = primary !== null && primary < n && des[primary] === undefined ? primary : (plainChannels[0] ?? null);
    return yKey === null ? [] : [{ datasetId: ds.id, xKey: own[yKey] ?? null, yKey, label: ds.name, labelFrom: "name" }];
  });
}

export { emptyGraphReason, NO_CURVES_REASON, UNRESOLVED_SOURCE } from "./linkedCurvesLite";
export { sanitizeLinkedCurves } from "./linkedCurvesSanitize";
