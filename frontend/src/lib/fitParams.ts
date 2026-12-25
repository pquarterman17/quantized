// Editable starting values and bounds for a REGISTRY fit model (MAIN_PLAN #30).
//
// The custom-equation path has had a guess/min/max table since it shipped; the
// registry path did not, which is why the plan recorded starting values and
// bounds as "design-constrained — registry fits expose no user bounds". That
// was simply wrong: `FitModel` carries `paramNames`, default `p0`, `lb` and
// `ub`, and both `calc.fitting.curve_fit` and `/api/fitting/fit` have accepted
// `p0`/`lower`/`upper`/`fixed` all along. Nothing was blocked; the control was
// just missing.
//
// Rows hold TEXT while editing (an empty bound means unbounded, and a
// half-typed "-" must not be parsed as a number mid-keystroke); parsing and
// validation happen once, at fit time.

import { ALL_HELD_ERROR, allHeld, checkParamRow } from "./paramRowCheck";
import type { FitModel, FitSpec } from "./types";

export interface FitParamRow {
  name: string;
  /** Starting value. Blank starts from the data-driven guess when the caller
   *  supplies one (`parseFitParams`), else the model's default; any number
   *  typed here is used as typed. */
  start: string;
  /** "" = unbounded. */
  min: string;
  /** "" = unbounded. */
  max: string;
  /** Hold this parameter at its start value instead of fitting it. */
  fixed: boolean;
  /** A tie: this parameter is computed from the free ones by this expression (calc.fit_constraints); absent or "" = free. */
  tie?: string;
}

export interface ParsedFitParams {
  p0: number[];
  /** Parallel to p0; -Infinity where unbounded, which is what the backend
   *  defaults to when `lower` is omitted. */
  lower: number[];
  upper: number[];
  fixed: boolean[];
  /** One expression per parameter ("" = free); absent when nothing is tied. */
  constraints?: string[];
  /** Set when the rows cannot be used — the caller refuses to fit and says why
   *  rather than sending a request the backend will reject. */
  error?: string;
}

/** Seed rows from a model's registry defaults. The START is seeded BLANK, not with
 *  the registry p0: a blank start means "automatic" (the data-driven guess, else the
 *  model default), and a number in the box is always one the user typed and the fit
 *  uses. Seeding the registry value used to make a typed start that happened to equal
 *  it indistinguishable from the seed, so it was silently replaced by the automatic one. */
export function rowsFromModel(model: FitModel | undefined): FitParamRow[] {
  if (!model) return [];
  return model.paramNames.map((name, i) => ({
    name,
    // A parameter the model holds by default shows its value: held rows keep the value they show.
    start: model.hold?.[i] ? String(model.p0[i]) : "",
    min: model.lb[i] == null ? "" : String(model.lb[i]),
    max: model.ub[i] == null ? "" : String(model.ub[i]),
    fixed: model.hold?.[i] === true,
  }));
}

/** Reopen a durable fit recipe in the editable parameter table. Missing
 * values deliberately fall back to registry defaults so legacy specs remain
 * editable without inventing constraints. */
export function rowsFromFitSpec(model: FitModel | undefined, spec: FitSpec): FitParamRow[] {
  return rowsFromModel(model).map((row, index) => ({
    ...row,
    ...(spec.p0?.[index] !== undefined ? { start: String(spec.p0[index]) } : {}),
    ...(spec.lower?.[index] !== undefined ? { min: spec.lower[index] === null ? "" : String(spec.lower[index]) } : {}),
    ...(spec.upper?.[index] !== undefined ? { max: spec.upper[index] === null ? "" : String(spec.upper[index]) } : {}),
    // No flags recorded: the fit ran with the model's own holds (on the untied parameters).
    fixed: spec.fixed?.[index] ?? (spec.constraints?.[index] ? false : row.fixed),
    ...(spec.constraints?.[index] ? { tie: spec.constraints[index] } : {}),
  }));
}

const tieOf = (r: FitParamRow): string => r.tie?.trim() ?? "";

/** Re-seed for a new model, KEEPING edits for parameters that survive by name.
 *
 *  Models often share parameter names (`amp`, `center`, `sigma`), and silently
 *  discarding a hand-tuned start when flipping Gaussian→Lorentzian would be a
 *  small betrayal of work the user just did. */
export function rowsForModel(
  model: FitModel | undefined,
  previous: readonly FitParamRow[],
  /** The model `previous` was seeded from: a row still equal to ITS seed is
   *  not an edit, so the new model seeds it fresh. Carrying an untouched
   *  default across (Linear's b = 0 into Quadratic) made the table look
   *  edited and froze that default as a typed start (integration review). */
  previousModel?: FitModel,
): FitParamRow[] {
  const seeded = rowsFromModel(previousModel);
  const same = (a: FitParamRow, b: FitParamRow | undefined) =>
    !!b && a.start === b.start && a.min === b.min && a.max === b.max && a.fixed === b.fixed && tieOf(a) === tieOf(b);
  return rowsFromModel(model).map((fresh) => {
    const kept = previous.find((p) => p.name === fresh.name);
    if (!kept || (previousModel && same(kept, seeded.find((s) => s.name === kept.name)))) return fresh;
    return { ...kept };
  });
}

/** Reset every row to the model's registry defaults, discarding edits. */
export function resetRows(model: FitModel | undefined): FitParamRow[] {
  return rowsFromModel(model);
}

/** Parse the table into the vectors `/api/fitting/fit` expects.
 *
 *  Validation is deliberately strict about the one mistake that produces a
 *  confusing FAILURE rather than a bad answer — min above max, which the
 *  bounded solver cannot satisfy at all. */
export function parseFitParams(
  rows: readonly FitParamRow[],
  model: FitModel | undefined,
  /** The data-driven starts (`/api/fitting/guess`) for the rows in
   *  `autoStartRows`: a start the user never typed is the same auto start an
   *  untouched table fits from, not the registry's static default. */
  guess?: readonly number[],
): ParsedFitParams {
  const empty: ParsedFitParams = { p0: [], lower: [], upper: [], fixed: [] };
  if (!model || rows.length === 0) return empty;

  const p0: number[] = [];
  const lower: number[] = [];
  const upper: number[] = [];
  const fixed: boolean[] = [];

  // A non-finite guess (the route sends NaN as null) leaves the row on its default.
  const auto = new Set(
    guess && guess.length === rows.length ? autoStartRows(rows, model).filter((i) => Number.isFinite(guess[i])) : [],
  );
  const constraints = rows.map(tieOf);
  for (let i = 0; i < rows.length; i++) {
    if (constraints[i]) {
      // A tied parameter is neither started nor bounded by the fit; the vectors only keep its place.
      p0.push(model.p0[i] ?? 1);
      lower.push(Number.NEGATIVE_INFINITY);
      upper.push(Number.POSITIVE_INFINITY);
      fixed.push(false);
      continue;
    }
    const row = auto.has(i) ? { ...rows[i]!, start: "" } : rows[i];
    // Shared with the equation table (lib/paramRowCheck); here a blank start
    // falls back to the model's default and a blank bound is unbounded.
    const r = checkParamRow(
      { name: row.name, start: row.start, min: row.min, max: row.max, held: row.fixed },
      { startLabel: "start", blankStart: auto.has(i) ? guess![i]! : model.p0[i] ?? 1 },
    );
    if ("error" in r) return { ...empty, error: r.error };
    // An auto start is clipped into the user's bounds (a typed one is checked).
    p0.push(auto.has(i) ? Math.min(Math.max(r.start, r.lo ?? -Infinity), r.hi ?? Infinity) : r.start);
    lower.push(r.lo ?? Number.NEGATIVE_INFINITY);
    upper.push(r.hi ?? Number.POSITIVE_INFINITY);
    fixed.push(row.fixed);
  }
  if (allHeld(fixed.filter((_, i) => !constraints[i]))) return { ...empty, error: ALL_HELD_ERROR };
  return { p0, lower, upper, fixed, ...(constraints.some(Boolean) ? { constraints } : {}) };
}

/** Rows whose start the user did not choose — blank — and that are free (a held row keeps
 *  the value it shows). In an EDITED table these start from the data-driven
 *  guess, exactly as every row does when the table is untouched: typing one
 *  start (or holding one parameter) used to send the static registry defaults
 *  for all the others (centre 0, width 1 …), and the fit fell apart. */
export function autoStartRows(rows: readonly FitParamRow[], model: FitModel | undefined): number[] {
  const seeded = rowsFromModel(model);
  return rows.flatMap((r, i) => (!r.fixed && !tieOf(r) && (!r.start.trim() || r.start === seeded[i]?.start) ? [i] : []));
}

/** Have the rows been changed from the model's defaults?
 *
 *  Used to keep the recipe honest AND the request lean: an untouched table is
 *  the registry default, so recording or sending it would add noise that says
 *  nothing about what the user actually chose. */
export function rowsAreDefault(
  rows: readonly FitParamRow[],
  model: FitModel | undefined,
): boolean {
  const base = rowsFromModel(model);
  if (base.length !== rows.length) return false;
  // A model that holds a parameter by default is never "default": the hold has to ride the request.
  if (base.some((b) => b.fixed) || rows.some(tieOf)) return false;
  return base.every(
    (b, i) =>
      b.start === rows[i].start &&
      b.min === rows[i].min &&
      b.max === rows[i].max &&
      rows[i].fixed === false,
  );
}

// The ±Infinity <-> null wire encoding lives in ./fitBoundsWire (eager code
// needs it without this module); re-exported so importers are unchanged.
export { boundsForWire, boundsFromWire } from "./fitBoundsWire";
