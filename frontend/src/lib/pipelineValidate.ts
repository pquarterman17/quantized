// Author-time check of an expression step, re-exported by lib/pipeline.ts.

import { compileFormula } from "./formula";
import { channelIndexOf } from "./formulaRename";

/** Author-time validation for an expression step (#7 / review finding 5):
 *  compile the formula (no eval — recursive-descent parser) and check its
 *  column references against the dataset's channel letters, both from the
 *  SAME parse pass (formula.ts's `onRef` hook — the same mechanism
 *  `referencedColumns` uses, inlined here so a real parse error keeps its
 *  own message instead of `referencedColumns`' generic "invalid"). Returns
 *  null when valid, else the error message to surface inline.
 *
 *  Deliberately never evaluates: the old version probed with a fabricated
 *  `{x:1, A:1, B:1, …}` row context, which has no fit snapshot and no
 *  aggregate/column window — so it rejected every `fit()`/`fitval()` and
 *  every aggregate (`mean(A)`, …) expression outright, regardless of
 *  whether the dataset actually has a usable fit. A syntax + reference
 *  check can't be fooled that way because it never runs the formula. */
export function validateExpression(expr: string, channelCount: number): string | null {
  const refs: string[] = [];
  try {
    compileFormula(expr, (name) => refs.push(name));
  } catch (e) {
    return e instanceof Error ? e.message : "parse error";
  }
  for (const name of refs) {
    if (name === "x") continue;
    const idx = channelIndexOf(name);
    if (idx === null || idx >= channelCount) return `unknown variable "${name}"`;
  }
  return null;
}
