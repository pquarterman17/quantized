// Column names in a typed formula -> the letters the evaluator reads: `col("Long Name")`, a bare long name, a short name.
// Moved out of formulaRefs.ts (at its size ceiling) with its bodies unchanged; it loads with that module.

import { shortIndex } from "./columnShortNames";
import { channelLetter } from "./formula";
import { canonicalFunctions } from "./formulaCanonical";
import type { ColumnShorts } from "./formulaExt";
import { CONSTS } from "./formulaFuncs";
import { letBoundTokens } from "./formulaLet";
import { tokenize } from "./formulaTokenize";
import type { Tok } from "./formulaTypes";

const isOp = (t: Tok | undefined, v: string): boolean => !!t && t.t === "op" && t.v === v;

// ── col("Long Name") -> letter ──────────────────────────────────────────

/** `expr` with every `col("Name")` naming a value column replaced by that
 *  column's letter. Unmatched names — a text column, or a typo the evaluator
 *  will then report — are left as written. THROWS when a name is shared by
 *  more than one column (exactly, or case-insensitively with no exact match):
 *  picking the first would silently compute from the wrong column. */
export function resolveColumnNames(typed: string, labels: readonly string[], props?: ColumnShorts): string {
  const expr = canonicalFunctions(typed); // `SUM(A)` is stored as `sum(A)`
  let toks: Tok[];
  try {
    toks = tokenize(expr);
  } catch {
    return expr; // the evaluator reports the syntax error itself
  }
  const edits: { from: number; to: number; text: string }[] = [];
  for (let i = 0; i + 3 < toks.length; i++) {
    const [t, open, name, close] = [toks[i], toks[i + 1], toks[i + 2], toks[i + 3]];
    if (!(t.t === "name" && t.v === "col" && isOp(open, "(") && name.t === "str" && isOp(close, ")"))) continue;
    const idx = shortIndex(props, labels.length, name.v) ?? indexOfName(labels, name.v);
    if (idx < 0 || t.p === undefined || close.p === undefined) continue;
    edits.push({ from: t.p, to: close.p + 1, text: channelLetter(idx) });
  }
  edits.push(...bareNameEdits(toks, labels, props));
  edits.sort((a, b) => a.from - b.from);
  let out = expr;
  for (const e of edits.reverse()) out = out.slice(0, e.from) + e.text + out.slice(e.to);
  return out;
}

/** A BARE long name (`Moment * 2`) stands for the column of that exact name
 *  when exactly one column has it (re-audit #17; Origin accepts the long
 *  name). Never rewritten: a letter (`A`, `AB` — letters win over a label
 *  spelled the same), `x`, a constant, a function call `name(…)`, and the
 *  column argument of `sheet("Name", L)`, which names the OTHER worksheet's
 *  column. Two columns with the name: THROWS, like col("Name"). */
function bareNameEdits(toks: readonly Tok[], labels: readonly string[], props?: ColumnShorts): { from: number; to: number; text: string }[] {
  const out: { from: number; to: number; text: string }[] = [];
  const bound = letBoundTokens(toks);
  toks.forEach((t, i) => {
    if (bound.has(i) || isOp(toks[i - 1], ".")) return; // a let() name, or fit(…).param
    if (t.t !== "name" || t.p === undefined || /^[A-Z]+$/.test(t.v) || ["x", "and", "or", "not"].includes(t.v) || Object.hasOwn(CONSTS, t.v)) return;
    if (isOp(toks[i + 1], "(") || (isOp(toks[i - 1], ",") && toks[i - 2]?.t === "str" && isOp(toks[i - 3], "(") && toks[i - 4]?.v === "sheet")) return;
    const short = shortIndex(props, labels.length, t.v); // a short name is the user's own choice for the column: it wins over a long name
    if (short !== undefined) return out.push({ from: t.p, to: t.p + t.v.length, text: channelLetter(short) });
    const hits = labels.flatMap((l, k) => (l === t.v ? [k] : []));
    if (hits.length > 1) {
      const letters = hits.map(channelLetter);
      throw new Error(`"${t.v}" is ambiguous: columns ${letters.join(", ")} are all named "${t.v}" — use the letter, e.g. ${letters[0]}`);
    }
    if (hits.length === 1) out.push({ from: t.p, to: t.p + t.v.length, text: channelLetter(hits[0]) });
  });
  return out;
}

function indexOfName(labels: readonly string[], name: string): number {
  const exact = labels.flatMap((l, i) => (l === name ? [i] : []));
  const key = name.trim().toLowerCase();
  const hits = exact.length ? exact : labels.flatMap((l, i) => (l.trim().toLowerCase() === key ? [i] : []));
  if (hits.length > 1) {
    const letters = hits.map(channelLetter);
    throw new Error(`col("${name}") is ambiguous: columns ${letters.join(", ")} are all named "${name}" — use the letter, e.g. col(${letters[0]})`);
  }
  return hits.length === 1 ? hits[0] : -1;
}
