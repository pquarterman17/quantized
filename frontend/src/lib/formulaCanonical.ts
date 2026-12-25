// Function names typed in another case (`=SUM(A)`, `Sqrt(A)`, Excel's habit)
// are rewritten to the app's own spelling BEFORE a formula is stored, so saved
// projects, recorded steps, `qz run`, exports and older versions read it. Only
// a name written as a call is touched, only when no function has exactly that
// spelling, and only when the app's function answers as Excel's does
// (lib/formulaExcel.ts); column names, units, constants and quoted text keep their
// case. The parsers stay case-sensitive. The Python twin is
// calc/column_formula_names.py.

import { AGGREGATE_NAMES } from "./formulaAggregates";
import { COMPLEX_NAMES } from "./formulaComplexNames";
import { DIST_NAMES } from "./formulaDistNames";
import { EXCEL_DIFFERS } from "./formulaExcel";
import { FUNCS } from "./formulaFuncs";
import { MATH_FUNCS, SPECIAL_NAMES, TEXT_NAMES } from "./formulaMath";
import { SIGNAL_NAMES, STAT_CALL_NAMES } from "./formulaStatNames";
import { LOOKUP_NAMES, WAVE2_NAMES } from "./formulaWave2Names";

/** Special forms with no table of their own, and lib/formulaRefs.ts's ROW_FUNCS
 *  (formulaCanonical.test.ts pins that every one of those keys is here). */
const FORMS = "if where row lag diff cumsum col sheet fit fitval rng let rowsum rowmean rowsd rowmin rowmax rown".split(" ");

const NAMES: ReadonlySet<string> = new Set([
  ...FORMS,
  ...Object.keys(FUNCS),
  ...Object.keys(MATH_FUNCS),
  ...AGGREGATE_NAMES,
  ...COMPLEX_NAMES,
  ...DIST_NAMES,
  ...SPECIAL_NAMES,
  ...TEXT_NAMES,
  ...SIGNAL_NAMES,
  ...STAT_CALL_NAMES,
  ...LOOKUP_NAMES,
  ...WAVE2_NAMES,
]);

export const functionNames = (): ReadonlySet<string> => NAMES;

/** Quoted text (and a quoted sheet name), or a name written as a call. */
const QUOTED_OR_CALL = /("[^"]*"?|'[^']*'?)|\b([A-Za-z_]\w*)(?=[ \t]*\()/g;

/** `expr` with every mis-cased function name respelled; anything else as typed. */
export function canonicalFunctions(expr: string): string {
  return expr.replace(QUOTED_OR_CALL, (all, quoted: string | undefined, name: string) => {
    if (quoted !== undefined || NAMES.has(name)) return all;
    const key = name.toLowerCase();
    const hits = [...NAMES].filter((n) => n.toLowerCase() === key);
    return hits.length === 1 && !Object.hasOwn(EXCEL_DIFFERS, hits[0]) ? hits[0] : all;
  });
}
