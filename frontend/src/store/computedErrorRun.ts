// Computed error bars (origin gap audit 2 #14): an error column that comes
// from a RULE instead of an existing column — √Y (counting statistics), a
// percent of Y, or a constant — created as a LINKED formula column and bound
// as the series' symmetric Y error, as ONE undo entry and ONE recorded step.
//
// Because the result is an ordinary computed column plus an ordinary error
// role (lib/errorRoles.ts), everything that already reads roles picks it up:
// the plot's error bars (every bound window, via syncDatasetWindowDocuments),
// the curve fit's "y errors" weighting (the live `errKeys`), and export (the
// column is a worksheet column, the role is the dataset's). Editing a Y cell
// recomputes the error, because the column is a formula of it.
//
// √Y is the counting error of the COUNTS behind Y. Raw counts: sqrt(max(Y, 1)).
// A rate (cps) that counted t seconds per point carries Y t counts, so the error
// is sqrt(max(Y t, 1)) / t — the same `countScale` the joint peak fit uses. With
// no counting time on file the counts are unknown: the old sqrt(max(Y, 1)) is
// kept and the status says the bars are only relative. The max(., 1) gives a
// zero-count (or background-subtracted negative) point σ = 1 count rather than
// σ = 0, which a weighted fit would treat as infinitely certain. Percent uses
// |Y| so the bar is never negative.
//
// SD / SEM of the data (gap audit 3 N9): the error is not a function of Y but
// of REPLICATE columns — the per-row sample standard deviation (n-1) across
// the chosen columns, or that divided by √n. A row with any blank replicate is
// blank (never a made-up SD). The mean series the bars describe is whichever
// series the user picked; the replicates are just columns.
//
// Weighted fits: the column is an ordinary bound error role, so a curve fit's
// "y errors" weighting (errKeys -> dyForFit, 1/σ²) reads it with no extra wiring.
//
// Lazy: only the Inspector's Error columns card and pipeline replay load it.

import { baseColumns, channelLetter, referencedColumns } from "../lib/formula";
import { errKeysFromBindings, inferErrorBindings, type ErrorBinding } from "../lib/errorRoles";
import { lit } from "../lib/macro";
import { channelIndexOf } from "../lib/formulaRename";
import { countScale, type CountScale } from "../lib/countScale";
import { LINKED_GRAPH_EDIT_NOTICE } from "../lib/rederived";
import type { ComputedColumn, Dataset } from "../lib/types";
import { uniqueTemplateName } from "../lib/uniqueName";
import { withRecomputedFormulas } from "./computedColumns";
import { withResolved } from "./pendingEdit";
import { useApp } from "./useApp";
import { syncDatasetWindowDocuments } from "./windowDocuments";
import { PROTECTED_NOTICE } from "../lib/sheetProtection";

export type ErrorSource = "sqrt" | "percent" | "constant" | "sd" | "sem";

export type ComputedErrorResult = { ok: true; message: string } | { ok: false; error: string };

/** The formula for `source` over column `letter` (`param` = percent or constant). */
export function errorExpr(source: ErrorSource, letter: string, param: number, reps: readonly string[] = [], scale: number | null = null): string {
  if (source === "sd" || source === "sem") {
    const n = reps.length;
    const mean = `((${reps.join(" + ")}) / ${n})`;
    const ss = reps.map((r) => `(${r} - ${mean}) * (${r} - ${mean})`).join(" + ");
    return source === "sd" ? `sqrt((${ss}) / ${n - 1})` : `sqrt((${ss}) / ${n - 1} / ${n})`;
  }
  if (source === "sqrt") return scale !== null && scale !== 1 ? `sqrt(max(${letter} * ${scale}, 1)) / ${scale}` : `sqrt(max(${letter}, 1))`;
  if (source === "percent") return `abs(${letter}) * ${param} / 100`;
  return `${param} + 0 * ${letter}`; // a constant, blank where Y is blank
}

/** What the counts behind column `target` of `ds` are (raw counts, a rate with a counting time, or unknown). */
export function countsOf(ds: Dataset, target: number): CountScale {
  return countScale(ds.data.units[target], ds.data.values.map((row) => row[target] as number), ds.data.metadata);
}

/** The formula a recorded √Y step uses on THIS dataset: its own counting time, never the one it was recorded on. */
export function sqrtExprFor(id: string, letter: string): string | null {
  const ds = useApp.getState().datasets.find((d) => d.id === id);
  const target = channelIndexOf(letter);
  if (!ds || target === null || target >= ds.data.labels.length) return null;
  return errorExpr("sqrt", letter, 0, [], countsOf(ds, target).scale);
}

function columnName(source: ErrorSource, label: string, param: number, nReps = 0): string {
  if (source === "sd") return `SD of ${nReps} (${label})`;
  if (source === "sem") return `SEM of ${nReps} (${label})`;
  if (source === "sqrt") return `√(${label})`;
  if (source === "percent") return `${param}% of ${label}`;
  return `±${param} (${label})`;
}

function checkParam(source: ErrorSource, param: number): string | null {
  if (source === "sqrt" || source === "sd" || source === "sem") return null;
  if (!Number.isFinite(param) || param < 0) return `the ${source === "percent" ? "percent" : "constant"} must be a non-negative number`;
  return null;
}

/** Bind channel `channel` of dataset `id` as `target`'s symmetric Y error in
 *  the state, the bound windows and (when it is on show) the live view. */
function bound(s: ReturnType<typeof useApp.getState>, id: string, next: Dataset, binding: ErrorBinding) {
  const roles = [...(next.errorRoles ?? inferErrorBindings(next.data)).filter((r) => r.channel !== binding.channel && !(r.target === binding.target && r.axis === "y")), binding];
  // (`r.channel !== binding.channel`: a name like "SD of 3 (mean)" is read by
  // `inferErrorBindings` as the error of the column BEFORE it — one column is
  // one error, the one just bound.)
  const withRoles = { ...next, errorRoles: roles };
  const live = s.activeId === id;
  return {
    datasets: s.datasets.map((d) => (d.id === id ? withRoles : d)),
    plotWindows: syncDatasetWindowDocuments(s.plotWindows, id, roles),
    ...(live
      ? {
          errKeys: { ...s.errKeys, ...errKeysFromBindings(roles) },
          hiddenChannels: [...new Set([...s.hiddenChannels, binding.channel])].sort((a, b) => a - b),
        }
      : {}),
  };
}

/** Add the computed error column for series `target` of dataset `id` and bind it. */
export async function addComputedError(
  id: string,
  target: number,
  source: ErrorSource,
  param = 0,
  /** The replicate channels an `sd`/`sem` source spans (>= 2, distinct). */
  replicates: readonly number[] = [],
): Promise<ComputedErrorResult> {
  const get = useApp.getState;
  const bad = checkParam(source, param);
  if (bad) return { ok: false, error: bad };
  const out = await withResolved(get, id, "adding an error column", (ds): ComputedErrorResult => {
    // A live graph's sheet is rebuilt from its sources: the column would be lost.
    if (ds.linkedCurves) return { ok: false, error: LINKED_GRAPH_EDIT_NOTICE };
    if (ds.protectedSheet) return { ok: false, error: PROTECTED_NOTICE };
    const label = ds.data.labels[target];
    if (label === undefined || target < 0) return { ok: false, error: "pick the series the error describes" };
    const letter = channelLetter(target);
    if (source === "sd" || source === "sem") {
      if (new Set(replicates).size < 2 || new Set(replicates).size !== replicates.length) {
        return { ok: false, error: "pick at least two different replicate columns" };
      }
      if (replicates.some((c) => c < 0 || ds.data.labels[c] === undefined)) return { ok: false, error: "a replicate column does not exist" };
    }
    const counts = source === "sqrt" ? countsOf(ds, target) : null;
    const expr = errorExpr(source, letter, param, replicates.map(channelLetter), counts?.scale ?? null);
    const name = uniqueTemplateName(columnName(source, label, param, replicates.length), new Set(ds.data.labels));
    const unit = ds.data.units[target] ?? "";
    const col: ComputedColumn = { name, expr, ...(unit ? { unit } : {}), deps: referencedColumns(expr).letters };
    get().recordHistory("add computed error");
    useApp.setState((s) => {
      const cur = s.datasets.find((d) => d.id === id)!;
      const formulas = [...(cur.formulas ?? []), col];
      const next: Dataset = { ...cur, formulas, ...withRecomputedFormulas(baseColumns(cur.data, cur.formulas?.length ?? 0), formulas) };
      const channel = next.data.labels.length - 1;
      return bound(s, id, next, { channel, target, axis: "y", side: "both" });
    });
    get().recordMacro(`Add error ${name}`, `qz.addColumn(${lit(name)}, ${lit(expr)}, { errorOf: ${lit(letter)} })`, {
      kind: "expression",
      params: { name, expr, errorOf: letter, ...(source === "sqrt" ? { errorSource: "sqrt" } : {}) },
    });
    get().touchDataset(id);
    const relative = counts && counts.scale === null ? ". The counts behind Y are unknown (no counts unit or counting time), so these bars are only relative" : "";
    const timed = counts && counts.scale !== null && counts.scale !== 1 ? ` (${counts.scale} s counted per point)` : "";
    return { ok: true, message: `added "${name}" and bound it as ${label}'s error bars${timed}${relative}` };
  });
  const r: ComputedErrorResult = out.ok ? out.value : { ok: false, error: out.error };
  get().setStatus(r.ok ? r.message : `Can't add the error column: ${r.error}`);
  return r;
}

/** Replay of a recorded computed-error step: the column `name` was just added
 *  by the plain formula path; bind it to column `letter` as its Y error. */
export function bindReplayedError(id: string, name: string, letter: string): boolean {
  const ds = useApp.getState().datasets.find((d) => d.id === id);
  const target = channelIndexOf(letter);
  const channel = ds ? ds.data.labels.lastIndexOf(name) : -1;
  if (!ds || target === null || target >= ds.data.labels.length || channel < 0) return false;
  useApp.setState((s) => bound(s, id, ds, { channel, target, axis: "y", side: "both" }));
  return true;
}
