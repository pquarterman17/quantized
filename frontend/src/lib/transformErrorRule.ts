// What an interactive transform does with the source's bound error columns.
//
//   Average curves  binds the SEM it computed (lib/transformAverage.ts)       -> not here
//   Resample        interpolates every column, error columns included. An
//                   interpolated sigma is not the error of an interpolated
//                   point, so on a NEW grid the columns stay as data but are no
//                   longer bound as error bars; the identity grid is exact.
//   Signal ops      a filter / smoother / reduction rewrites the channels it
//                   read; the output holds no error column.
//   Reshape         transpose / stack / unstack / pivot rebuild the columns: bindings dropped. Join, Append, Remove
//                   duplicates and Extract rows keep the columns: each binding follows its column by name.
//   Dataset math    combines two curves into one column; neither curve's error
//                   is propagated (a quadrature sum would assume independence
//                   and an interpolated B).
//
// None of this invents a number: an error is either carried exactly or left
// out, and the status line says which.

import { errorsNotCarriedNote } from "./derivedErrorCarry";
import { figureSeedErrorBindings, inferErrorBindings, type ErrorBinding } from "./errorRoles";
import type { DataStruct, Dataset } from "./types";

export interface TransformErrorRule {
  /** Explicit bindings for the output (an empty list switches label-inferred bars off); absent = leave as is. */
  errorRoles?: ErrorBinding[];
  /** Status wording ("" when the source bound no error). */
  note: string;
}

const sameGrid = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/** The columns of `out` are the source's own, row for row of whatever rows it kept (Join's left columns, Append, Remove
 *  duplicates, Extract rows): each bound error follows its column BY NAME and unit, and is dropped (with a note) when it
 *  cannot be placed on exactly one column. The source's explicit bindings are re-stated on the output's channel numbers;
 *  a source with none leaves the output's own label inference (the same labels give the same bindings). */
export function carryRolesByLabel(source: Dataset, out: DataStruct): TransformErrorRule {
  const bindings = figureSeedErrorBindings(source);
  if (!bindings.length) return { note: "" };
  const place = (ch: number): number | null => {
    if (ch < 0) return ch === -1 ? -1 : null;
    const label = source.data.labels[ch];
    const hits = out.labels.flatMap((l, i) => (l === label && (out.units[i] ?? "") === (source.data.units[ch] ?? "") ? [i] : []));
    const same = source.data.labels.filter((l, i) => l === label && (source.data.units[i] ?? "") === (source.data.units[ch] ?? "")).length;
    return hits.length === 1 && same === 1 ? hits[0]! : null;
  };
  const moved = bindings.map((b) => ({ ...b, channel: place(b.channel), target: place(b.target) }));
  if (moved.some((b) => b.channel === null || b.target === null || (b.target === -1 && b.axis === "y"))) {
    return { errorRoles: [], note: errorsNotCarriedNote(source, "its column could not be matched to exactly one column of the output") };
  }
  if (!source.errorRoles) return { note: "" };
  // Explicit roles switch label inference off for the whole sheet, so the columns a Join added from the other worksheet
  // keep theirs by stating them too (only bindings that touch none of the source's own columns).
  const own = new Set(source.data.labels.map((_, i) => place(i)));
  const added = inferErrorBindings(out).filter((b) => b.axis === "y" && !own.has(b.channel) && !own.has(b.target));
  return { errorRoles: [...(moved as ErrorBinding[]), ...added], note: "" };
}

const REBUILT = "the output's columns are rebuilt, so a bound error would land on the wrong column";

export function transformErrorRule(op: string, primary: Dataset, out: DataStruct): TransformErrorRule {
  if (!figureSeedErrorBindings(primary).length) return { note: "" };
  switch (op) {
    case "transpose": case "stack": case "unstack":
      return { errorRoles: [], note: errorsNotCarriedNote(primary, REBUILT) };
    case "fillmissing": case "standardize":
      return { errorRoles: [], note: errorsNotCarriedNote(primary, op === "standardize" ? "the values are standardized, which is not a transform of an error" : "a filled value has no measured error") };
    case "join": case "merge": case "dedupe":
      return carryRolesByLabel(primary, out);
    case "resample":
      return sameGrid(out.time, primary.data.time)
        ? { note: "" }
        : { errorRoles: [], note: errorsNotCarriedNote(primary, "interpolated onto a new X, so the columns are kept as data and no longer drawn as error bars") };
    case "sigop":
      return { note: errorsNotCarriedNote(primary, "the filtered or reduced curve has no simple pointwise error") };
    case "algebra":
      return { note: errorsNotCarriedNote(primary, "the combined curve's error is not propagated") };
    default:
      return { note: "" };
  }
}

/** The dataset field the rule sets, for spreading into a new output (nothing when the rule leaves the roles alone). */
export function transformErrorPatch(op: string, primary: Dataset, out: DataStruct): Pick<Dataset, "errorRoles"> | Record<string, never> {
  const { errorRoles } = transformErrorRule(op, primary, out);
  return errorRoles ? { errorRoles } : {};
}
