// `fitval("Model", expr)` in an exported script (plan item 51). The app evaluates the fitted MODEL at `expr`: the
// snapshot's model formula (lib/derivedFitModels.ts, over `x` and `p0..pn`) with the fit's numbers. The script has no
// fit, so the exporter writes that same evaluation as plain formula text: the model formula with `x` replaced by the
// argument (in parentheses) and each `pN` by the number the step kept. The script's evaluator then runs the very
// expression the app ran, over the same constants. Anything it cannot write (no kept model formula, a missing or
// non-finite number, a call it cannot read) is refused with its reason: fail closed, never dropped.

import type { KeptFit } from "./pipelineFitRefs";

const CALL = /\bfitval\s*\(/g;
const MODEL = /^\s*(["'])([^"'\\]*)\1\s*,/;

/** The index just past the `)` closing a call whose argument text starts at `from`, skipping quoted text; -1 if none. */
function closeOf(src: string, from: number): number {
  let depth = 1;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'") {
      i = src.indexOf(c, i + 1);
      if (i < 0) return -1;
    } else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i;
  }
  return -1;
}

const number = (v: number): string => (v < 0 ? `(${v})` : String(v)); // the parser has no unsigned literal after an operator

/** The model formula at `arg` with the kept numbers, or why not. */
function model(snap: KeptFit, name: string, arg: string): { text: string } | { problem: string } {
  if (!snap.expr) return { problem: `fitval("${name}") needs the model's formula, which the step did not keep (it was recorded before the formula was kept); delete the column and add it again to export it` };
  let bad: string | null = null;
  const text = snap.expr.replace(/\b(?:x|p(\d+))\b/g, (all, n: string | undefined) => {
    if (n === undefined) return `(${arg})`;
    const v = snap.params[Number(n)];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      bad ??= `fit "${name}" has no usable value for p${n} in the numbers the step kept`;
      return all;
    }
    return number(v);
  });
  return bad ? { problem: bad } : { text: `(${text})` };
}

/** `expr` with every fitval() call written out as the model formula over its argument, or why it cannot be. */
export function expandFitval(expr: string, fits: readonly KeptFit[]): { expr: string } | { problem: string } {
  CALL.lastIndex = 0;
  const first = CALL.exec(expr);
  if (!first) return { expr };
  const start = first.index + first[0].length;
  const named = MODEL.exec(expr.slice(start));
  const end = closeOf(expr, start);
  if (!named || end < 0) return { problem: 'it has a fitval() call the script cannot read (the form is fitval("Model", expression))' };
  const argFrom = start + named[0].length;
  const arg = expandFitval(expr.slice(argFrom, end).trim(), fits);
  if ("problem" in arg) return arg;
  const snap = fits.find((f) => f.model === named[2]);
  if (!snap) return { problem: `fitval("${named[2]}"): the step kept no numbers for that fit` };
  const body = model(snap, named[2]!, arg.expr);
  if ("problem" in body) return body;
  const rest = expandFitval(expr.slice(end + 1), fits);
  return "problem" in rest ? rest : { expr: expr.slice(0, first.index) + body.text + rest.expr };
}
