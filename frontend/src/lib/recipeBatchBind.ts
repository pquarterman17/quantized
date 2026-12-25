// A saved recipe run over many files (the Pipeline "Batch…", the folder run): which of EACH file's columns
// the recipe's recorded steps read. One matcher for every multi-file path: the same `defaultBindings` /
// `preflightRecipe` / `conformData` as Apply… (lib/recipePreflight.ts), asked before any step runs.
//
// Recorded steps address columns by POSITION (a fit's `yKey`, a formula's letters, a stack's channels), so a
// file whose columns are in another order, or carry another column in front, would be read WRONG with no error.
// Hence, per file:
//   - "name" (default): every column the recipe reads is looked up by name (trimmed, case-insensitive). Missing,
//     present twice, or in another unit = the file is refused with the reason in plain words. X (name and unit)
//     is checked the same way. Units are never converted.
//   - "position": names are not compared (a name that contains the file name legitimately differs per file);
//     the recorded position is used and the UNITS are still compared. Too few columns = refused.
//   - a recipe with no recorded input (`expects` absent: saved before it existed, or with "no example") can only
//     run by position; every row says so, and a file with fewer columns than the steps address is refused.
// A file that passes with columns in another place gets a working copy laid out like the recording input
// (`conformData`); the caller runs the steps on it. Pure.

import { addedColumnNames, addedNames, asFileOf, columnSteps, inputColumnRefs, inputSegment, inputWidth, type RecipeExpectations } from "./recipeExpect";
import { widthBounds, widthNote, widthRefusal } from "./recipeWidth";
import { conformData, defaultBindings, isIdentityBinding, preflightRecipe, type Binding, type Conformed } from "./recipePreflight";
import { stepsReadX } from "./recipeExpectX";
import { fileColumnsText, norm, text, xOf, type MatchBy } from "./columnMatch";
export { bindColumn, fileColumnsText, xRefusal, type WantedColumn } from "./columnMatch";
import type { PipelineStep } from "./pipeline";
import type { DataStruct, Dataset } from "./types";

export type { MatchBy } from "./columnMatch";

export const X_NOT_RECORDED_NOTE = "X was not recorded, so it was not compared";
export const UNRECORDED_NOTE = "columns matched by position: this recipe has no recorded column names";

export interface BatchBind {
  /** Why this file cannot run (nothing runs on it), or null. */
  refusal: string | null;
  /** Said on the row even though the file runs. */
  notes: string[];
  /** How this file's columns were matched, for the row and the summary. */
  matching: "name" | "position" | "position (no recorded names)";
  bindings: Binding[];
  /** The columns are not where the recipe recorded them: run on `conform(data)`. */
  conform: boolean;
}


/** The columns by position: expected column i is the file's column i (an unread filler position past the end
 *  is blank; a read one past the end stays unbound = refused). */
function positionBindings(columns: RecipeExpectations["columns"], d: DataStruct): Binding[] {
  return columns.map((c, i) => (i < d.labels.length ? i : c.required ? null : "blank"));
}

/** Expected columns found more than once by name in `d`. */
export function duplicated(columns: RecipeExpectations["columns"], d: DataStruct): string[] {
  const out: string[] = [];
  for (const c of columns) {
    if (!c.required) continue;
    const at = d.labels.flatMap((l, k) => (norm(l) === norm(c.name) ? [k + 1] : []));
    if (at.length > 1) out.push(`has “${c.name}” ${at.length} times (columns ${at.join(", ")}): cannot tell which one the recipe means`);
  }
  return out;
}

/** The fewest columns the steps address (recipes with no recorded input): a position past them may be one they add. */
function widthNeeded(steps: readonly PipelineStep[]): number {
  const added = new Set<string>();
  let need = 0;
  for (const s of columnSteps(steps)) {
    for (const c of inputColumnRefs([s]).cols) need = Math.max(need, c - added.size + 1);
    addedNames(s).forEach((n) => added.add(n));
  }
  return need;
}

/** Decide how `ds` binds to the recipe. `workspaceIds`: every loaded dataset id (a step's recorded reference). */
export function bindForBatch(
  recipe: { steps: readonly PipelineStep[]; expects?: RecipeExpectations },
  ds: Dataset,
  workspaceIds: ReadonlySet<string>,
  matchBy: MatchBy = "name",
): BatchBind {
  // A recipe that corrects reads the file as it was: compare names and units before any correction on it.
  const seen = asFileOf(recipe.steps, ds);
  const d = seen.data;
  const have = fileColumnsText(d);
  const exp = recipe.expects;
  if (!exp) {
    const need = widthNeeded(recipe.steps);
    const base = { notes: [UNRECORDED_NOTE], matching: "position (no recorded names)" as const, bindings: [], conform: false };
    return d.labels.length < need
      ? { ...base, refusal: `needs at least ${need} column${need === 1 ? "" : "s"} (matched by position: this recipe has no recorded column names); this file has ${d.labels.length}: ${have}` }
      : { ...base, refusal: null };
  }
  const byPosition = matchBy === "position";
  const refusals: string[] = [];
  const notes: string[] = [];
  const bindings = byPosition ? positionBindings(exp.columns, d) : defaultBindings(exp.columns, d);
  if (!byPosition) refusals.push(...duplicated(exp.columns, d).map((r) => r));
  const pf = preflightRecipe({ steps: recipe.steps, expects: exp }, seen, bindings, workspaceIds, false, { xNameBlocks: true, ignoreNames: byPosition });
  const missing: string[] = [];
  for (const issue of pf.issues) {
    if (!issue.blocking) continue;
    const c = issue.col === undefined ? undefined : exp.columns[issue.col];
    if (issue.kind === "missing-column" || issue.kind === "blank-required") {
      if (c) missing.push(text(c));
    } else if (issue.kind === "unit-mismatch" && c && issue.bound !== undefined) {
      refusals.push(`needs ${text(c)}; this file has ${text({ name: d.labels[issue.bound] ?? "", unit: d.units[issue.bound] ?? "" })}`);
    } else if (issue.kind === "x-column-unit" || issue.kind === "x-column-name") {
      refusals.push(`needs X column ${text(exp.x ?? { name: "x", unit: "" })}; this file has X column ${text(xOf(seen))}`);
    } else if (!["no-steps", "no-output", "fit-not-kept", "corrections-conflict"].includes(issue.kind)) {
      refusals.push(issue.text);
    }
  }
  if (missing.length) {
    refusals.unshift(
      byPosition
        ? `needs at least ${exp.columns.length} columns (matched by position); this file has ${d.labels.length}: ${have}`
        : `needs ${missing.join(", ")}; this file has ${have}`,
    );
  }
  // The columns the steps will really find: a rearranged copy of a recipe that adds columns ends at the recorded ones.
  const own = inputWidth(recipe.steps, ds);
  const bounds = widthBounds(recipe.steps, exp);
  const shifted = widthRefusal(bounds, !isIdentityBinding(bindings) && addedColumnNames(recipe.steps).length ? exp.columns.length : own, byPosition);
  if (shifted && !missing.length) refusals.push(shifted);
  const unsure = widthNote(bounds, byPosition);
  if (unsure) notes.push(unsure);
  const otherWidth = exp.fullWidth === true && own !== exp.columns.length;
  if (otherWidth && d.labels.length > exp.columns.length) notes.push(`columns after ${exp.columns.length} are left out: the recipe adds its own there`);
  // A rearranged working copy holds the corrected values, so the recipe's own correction would apply twice.
  if (ds.corrections && (otherWidth || !isIdentityBinding(bindings)) && inputSegment(recipe.steps).some((s) => s.kind === "correction" || s.kind === "reset")) {
    refusals.push("this file has corrections applied and its columns are not laid out like the recipe's: reset its corrections first");
  }
  const unique = [...new Set(refusals)];
  if (byPosition) {
    const renamed = exp.columns.flatMap((c, i) => {
      const b = bindings[i];
      return c.required && typeof b === "number" && norm(d.labels[b]) !== norm(c.name) ? [`“${d.labels[b]}” as “${c.name}”`] : [];
    });
    notes.push(`columns matched by position (names not compared)${renamed.length ? `: ${renamed.join(", ")}` : ""}`);
  }
  // A unit the file does not state cannot disagree; say it rather than assume it silently.
  exp.columns.forEach((c, i) => {
    const b = bindings[i];
    if (c.required && c.unit && typeof b === "number" && !(d.units[b] ?? "").trim()) notes.push(`“${d.labels[b]}” states no unit (the recipe was recorded with ${c.unit})`);
  });
  // A recipe saved before X was recorded cannot be checked on X: say so on the row, as for a missing unit.
  if (!exp.x && stepsReadX(inputSegment(recipe.steps))) notes.push(X_NOT_RECORDED_NOTE);
  if (exp.x?.unit && !xOf(seen).unit) notes.push(`x states no unit (the recipe was recorded with ${exp.x.unit})`);
  return {
    refusal: unique.length ? unique.join("; ") : null,
    notes,
    matching: byPosition ? "position" : "name",
    bindings,
    conform: otherWidth || !isIdentityBinding(bindings),
  };
}

/** The file's rows laid out like the recording input (the bound columns at the recorded positions). */
export function conformForBatch(recipe: { steps: readonly PipelineStep[]; expects?: RecipeExpectations }, d: DataStruct, bind: BatchBind): Conformed {
  const e = recipe.expects;
  // No step reads an added column by position: the file's other columns stay, after the recorded ones.
  const free = e !== undefined && !e.fullWidth && widthBounds(recipe.steps, e) === null;
  return conformData(d, e?.columns ?? [], bind.bindings, free ? [] : recipe.steps, e?.fullWidth);
}
