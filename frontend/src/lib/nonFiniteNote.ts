// After a formula column is added: say so when some of its values are not finite (NaN or ±Infinity), with the usual cause read
// off the expression. The column is kept as it is; this only names the problem where the user is looking (usability pass 33).

/** The values of a column that are NaN or infinite, or `null` for a blank cell: blanks are not counted (a missing value is not a formula result). */
export function countNonFinite(values: readonly (number | null | undefined)[]): number {
  let n = 0;
  for (const v of values) if (typeof v === "number" && !Number.isFinite(v)) n++;
  return n;
}

/** The likely cause of non-finite results of `expr`, or "" when none can be named. */
export function nonFiniteCause(expr: string): string {
  const e = expr.toLowerCase();
  if (/\b(log|ln|log10|log2)\s*\(/.test(e)) return "log of values ≤ 0";
  if (/\bsqrt\s*\(/.test(e)) return "square root of negative values";
  if (/\bacos\s*\(|\basin\s*\(/.test(e)) return "arc function outside −1…1";
  if (e.includes("/")) return "division by zero";
  return "";
}

/** `Added "C": 12 of 50 values are not finite (log of values ≤ 0)`, or null when every value is finite. */
export function nonFiniteNote(name: string, expr: string, values: readonly (number | null | undefined)[]): string | null {
  const bad = countNonFinite(values);
  if (bad === 0) return null;
  const cause = nonFiniteCause(expr);
  const which = bad === values.length ? `all ${bad}` : `${bad} of ${values.length}`;
  return `Added "${name}": ${which} values are not finite${cause ? ` (${cause})` : ""}`;
}
