// How many plotted values a probability, probit or logit axis cannot draw (second-x, P4): a value at or beyond 0 or 100 % has no
// quantile, so the curve skips it (`axisScales.inProbDomain`). The Axis popup says the count, so the gap in the curve is explained.
// Lazy: only the Axis popup reads it.

import { inProbDomain, type ProbUnit } from "./axisScales";
import { columnOf } from "./categorical";
import type { DataStruct } from "./types";

/** The finite values of channels `cols` (-1 = the sheet's X) outside the open domain of `unit`, and how many finite values there are. */
export function probOutside(data: DataStruct, cols: readonly number[], unit: ProbUnit): { outside: number; total: number } {
  let outside = 0;
  let total = 0;
  for (const c of cols) {
    for (const v of columnOf(data, c)) {
      if (!Number.isFinite(v)) continue;
      total += 1;
      if (!inProbDomain(v, unit)) outside += 1;
    }
  }
  return { outside, total };
}

/** The popup's sentence, or null when everything is drawn. */
export function probOutsideNote(data: DataStruct, cols: readonly number[], unit: ProbUnit): string | null {
  const { outside, total } = probOutside(data, cols, unit);
  if (!outside) return null;
  const range = unit === "fraction" ? "0 to 1" : "0 to 100 %";
  return `${outside} of ${total} values lie outside ${range} and are not drawn.`;
}
