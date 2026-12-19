// What an interactive transform does with the source's bound error columns.
//
//   Average curves  binds the SEM it computed (lib/transformAverage.ts)       -> not here
//   Resample        interpolates every column, error columns included. An
//                   interpolated sigma is not the error of an interpolated
//                   point, so on a NEW grid the columns stay as data but are no
//                   longer bound as error bars; the identity grid is exact.
//   Signal ops      a filter / smoother / reduction rewrites the channels it
//                   read; the output holds no error column.
//   Dataset math    combines two curves into one column; neither curve's error
//                   is propagated (a quadrature sum would assume independence
//                   and an interpolated B).
//
// None of this invents a number: an error is either carried exactly or left
// out, and the status line says which.

import { errorsNotCarriedNote } from "./derivedErrorCarry";
import { figureSeedErrorBindings, type ErrorBinding } from "./errorRoles";
import type { DataStruct, Dataset } from "./types";

export interface TransformErrorRule {
  /** Explicit bindings for the output (an empty list switches label-inferred bars off); absent = leave as is. */
  errorRoles?: ErrorBinding[];
  /** Status wording ("" when the source bound no error). */
  note: string;
}

const sameGrid = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

export function transformErrorRule(op: string, primary: Dataset, out: DataStruct): TransformErrorRule {
  if (!figureSeedErrorBindings(primary).length) return { note: "" };
  switch (op) {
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
