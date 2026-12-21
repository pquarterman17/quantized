// Curve Fit — Global fit, pure helpers (no React, no store). Which series a
// global fit can run on, the (x, y) each one sends, the sharing constraints the
// route takes, how a fitted curve maps back onto its dataset's rows (the fit
// overlay), and the result/report tables.
//
// A MEMBER is one fitted series: a dataset plus its X/Y channels. Two sources:
//   * channels — several Y channels of the active dataset against its plotted X;
//   * datasets — the active dataset's plotted X/primary-Y columns, found BY
//     LABEL in each other dataset (a run series from one instrument). A dataset
//     lacking either column is listed as missing, never silently rebound to
//     another column (the fail-closed rule the Origin bindings follow).

import { bindColumn, xOf, xRefusal } from "../../../lib/columnMatch";
import { dropGapRows, restoreGapRows, type FinitePairs } from "../../../lib/api/finitePairs";
import type { GlobalFitResult } from "../../../lib/api/globalFit";
import type { FitRangeInput } from "../../../lib/analysisRangeRule";
import { errorBoundChannels } from "../../../lib/fitChannels";
import { selectedFitData } from "../../../lib/fitselection";
import { curvePointRows } from "../../../lib/measuredRows";
import { ownXKey } from "../../../lib/perSeriesX";
import type { RowRange } from "../../../lib/rowRange";
import { activeRowIndices, analysisData, droppedRows, expandToFull } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";

export type GlobalSource = "channels" | "datasets";

export interface GlobalMember {
  datasetId: string;
  xKey: number | null;
  yKey: number;
  label: string;
}

/** The shared row window as one series reads it: positions, "rows 11 to 40" of the series' own worksheet. A named range is a
 *  block of ONE worksheet (the active one): for another worksheet's series it is refused with that reason, never read on its
 *  positions as if it were a plain window. `onActive`: the series is on the worksheet the window was set on. */
export function sharedRowWindow(window: RowRange | null, onActive: boolean): RowRange | null {
  if (!window) return null;
  const refused = window.refused ?? (window.named !== undefined && !onActive
    ? `The row range follows the named range "${window.namedAs ?? window.named}", which is a block of one worksheet. Use a plain row range, or Whole data.` : undefined);
  return { from: window.from, to: window.to, ...(window.was !== undefined ? { was: window.was } : {}), ...(refused !== undefined ? { refused } : {}) };
}

export const memberKey = (m: Pick<GlobalMember, "datasetId" | "yKey">): string => `${m.datasetId}:${m.yKey}`;

/** Every value channel of `ds` except the plotted X, role-tagged columns and error columns. */
export function channelMembers(ds: Dataset, xKey: number | null): GlobalMember[] {
  const errorColumns = errorBoundChannels(ds); // an error column is not a curve (lib/fitChannels)
  return ds.data.labels
    .map((label, yKey) => ({ datasetId: ds.id, xKey, yKey, label }))
    .filter((m) => m.yKey !== xKey && !ds.channelRoles?.[m.yKey] && !errorColumns.has(m.yKey));
}

/** The active dataset's X/primary-Y columns, matched by label in each dataset. */
export function datasetMembers(
  datasets: readonly Dataset[],
  active: Dataset,
  xKey: number | null,
  yKey: number,
): { members: GlobalMember[]; missing: string[] } {
  const members: GlobalMember[] = [];
  const missing: string[] = [];
  const want = (k: number) => ({ name: active.data.labels[k] ?? "", unit: (active.data.units[k] ?? "").trim() });
  for (const ds of datasets) {
    if (ds.id === active.id) {
      members.push({ datasetId: ds.id, xKey, yKey, label: ds.name });
      continue;
    }
    // The active sheet's plotted X / Y found BY NAME AND UNIT (lib/columnMatch.ts, as every multi-sheet path): a
    // sheet with the column missing, doubled or in another unit is listed with the reason, never silently rebound.
    const y = bindColumn(want(yKey), ds.data, "name", yKey);
    const x = xKey == null ? null : bindColumn(want(xKey), ds.data, "name", xKey);
    const why = "refusal" in y ? y.refusal : x && "refusal" in x ? x.refusal : xKey == null ? xRefusal(xOf(active), xOf(ds), "name") : null;
    if (why) missing.push(`${ds.name} (${why})`);
    else members.push({ datasetId: ds.id, xKey: x && "col" in x ? x.col : null, yKey: (y as { col: number }).col, label: ds.name });
  }
  return { members, missing };
}

export interface MemberData {
  /** The X column `x` came from (the Y's own X; null = time). */
  xKey: number | null;
  x: number[];
  y: number[];
  pairs: FinitePairs;
  /** The worksheet row of each pre-gap pair when a fit range narrowed the rows (absent = the whole analysis view). */
  sourceRows?: number[];
  /** The analysis-row index of each pre-gap pair when a fit range narrowed the rows (absent = pair i is analysis row i). */
  analysisRows?: number[];
}

/** The member's analysis rows (exclusions/filters applied), gap rows dropped,
 *  narrowed to `range` (X values or worksheet rows) when one is set. */
export function memberData(ds: Dataset, m: GlobalMember, range?: FitRangeInput | null): MemberData | null {
  // A SIMS element is read through the shared fit input path (its measured rows only), as a ranged member is.
  if ((range && (range.range || range.rowRange)) || curvePointRows(ds.data, [m.xKey, m.yKey]).mask) {
    const sel = selectedFitData(ds, m.xKey, [m.yKey], null, { rowIds: null, range: range?.range ? { ...range.range, source: "manual" } : null, rowRange: range?.rowRange ?? null });
    if (!sel) return null;
    const pairs = dropGapRows(sel.x, sel.y);
    return { xKey: sel.xKey, x: pairs.x, y: pairs.y, pairs, sourceRows: sel.sourceRows, analysisRows: sel.analysisRows };
  }
  const data = analysisData(ds);
  if (!data) return null;
  const xKey = ownXKey(ds, m.xKey, m.yKey); // a secondary-X Y fits against its own X
  const x = xKey == null ? data.time : data.values.map((row) => row[xKey]);
  const y = data.values.map((row) => row[m.yKey]);
  const pairs = dropGapRows(x, y);
  return { xKey, x: pairs.x, y: pairs.y, pairs };
}

/** A fitted curve aligned to ALL of the dataset's rows (gaps and dropped rows
 *  null/NaN), in register with the full-length plot x — the fit overlay. */
export function memberOverlay(ds: Dataset, pairs: FinitePairs, yFit: readonly (number | null)[], rows?: readonly number[]): (number | null)[] {
  const n = ds.data.time.length;
  const kept = rows ?? activeRowIndices(n, droppedRows(ds));
  const aligned = restoreGapRows(yFit, pairs);
  return kept.length === n ? aligned : expandToFull(aligned, kept, n);
}

/** One sharing group per shared parameter, spanning every member. */
export function shareConstraints(
  names: readonly string[],
  shared: readonly boolean[],
  k: number,
): { param_name: string; datasets: number[] }[] {
  const all = Array.from({ length: k }, (_, i) => i);
  return names.filter((_, j) => shared[j]).map((param_name) => ({ param_name, datasets: [...all] }));
}

type Num = number | null;

export interface GlobalRow {
  param: string;
  /** "shared", or the member's label. */
  dataset: string;
  value: Num;
  error: Num;
}

/** Shared values once each, then every member's own (per-dataset) values. */
export function resultRows(r: GlobalFitResult, members: readonly GlobalMember[]): GlobalRow[] {
  const has = (i: number, param: string) => r.datasetParamNames?.[i]?.includes(param) ?? true;
  const isShared = (i: number, j: number) => r.shared.some((g) => g.paramIdx === j && g.datasets.includes(i));
  const rows: GlobalRow[] = r.shared.map((g) => ({
    param: r.paramNames[g.paramIdx] ?? g.name,
    dataset: "shared",
    value: g.value,
    error: g.error,
  }));
  members.forEach((m, i) => {
    r.paramNames.forEach((param, j) => {
      if (has(i, param) && !isShared(i, j)) rows.push({ param, dataset: m.label, value: r.params[i]?.[j] ?? null, error: r.errors[i]?.[j] ?? null });
    });
  });
  return rows;
}

/** One report row per member: every parameter (shared ones repeat), its
 *  error, and R². Every row has the same keys (the report table's columns come
 *  from the first row), so a parameter a series' model lacks is null. */
export function reportRecords(r: GlobalFitResult, members: readonly GlobalMember[]): Record<string, unknown>[] {
  return members.map((m, i) => {
    const rec: Record<string, unknown> = { dataset: m.label };
    if (r.datasetModels) rec.model = r.datasetModels[i] ?? null;
    r.paramNames.forEach((p, j) => {
      rec[p] = r.params[i]?.[j] ?? null;
      rec[`± ${p}`] = r.errors[i]?.[j] ?? null;
    });
    rec["R²"] = r.R2[i] ?? null;
    rec["RMSE (divided by N, y units)"] = r.RMSE?.[i] ?? null; // the window's per-series table shows it
    return rec;
  });
}
