// What a formula does with a complex column (W23): it READS THE REAL PART. A column reference in a formula is a real
// number per row (lib/formula.ts: complex values live inside an expression, never in a cell, COMPLEX_FORMULA_CONTRACT C1),
// so `A*2` doubles Re(A) and `abs(A)` is |Re(A)|. The dialog and the formula bar say so, and name the way to the
// imaginary part: Split into real and imaginary, or the column's own part columns.

import { columnsRead, parseExpr } from "./derivedExprAst";
import { isComplexColumn } from "./complexColumn";
import { channelIndexOf } from "./formulaRename";
import type { Dataset } from "./types";

/** The sentence for the complex columns `expr` reads, or null when it reads none (or cannot be parsed yet). */
export function complexReadNote(ds: Pick<Dataset, "data" | "columnProps">, expr: string): string | null {
  let letters: string[];
  try {
    letters = [...columnsRead(parseExpr(expr))];
  } catch {
    return null;
  }
  const names = letters.flatMap((l) => {
    const c = l === "x" ? null : channelIndexOf(l);
    return c !== null && c < ds.data.labels.length && isComplexColumn(ds, c) ? [`${l} (${ds.data.labels[c]})`] : [];
  });
  if (names.length === 0) return null;
  return `${names.join(", ")} ${names.length === 1 ? "is a complex column" : "are complex columns"}: a formula reads the real part only. For the imaginary part, split the column into real and imaginary first.`;
}
