// A kept COLUMN formula that reads a column holding cell-formula error cells (lib/cellFormulaErrors.ts). The column engine sees
// an error cell as a blank (NaN). A row-by-row formula (`A*2`) is right to give a blank row there and nothing else. A formula
// that COMBINES rows (`sum(A)`, `A-mean(A)`, `cumsum(A)`) would silently skip the cell and show a partial value, so the
// column becomes that error: blank, with the reason naming the first error cell. Told apart by running the formula a second
// time with the error cells set to 0: a row that holds no error cell and still changes depends on them through another row.

import { addressOf, type ErrorIndex, passedOn } from "./cellFormulaErrors";
import { calcColumnFormulas } from "./columnFormulaRun";
import { referencedColumns } from "./formula";
import type { Dataset } from "./types";

const index = (letter: string): number => [...letter].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** `{ values, why }` when column `col`'s formula must become an error, else undefined. `values` are the live values (the formula already ran). */
export function propagateIntoColumn(d: Dataset, work: Dataset, values: number[][], col: number, errors: ErrorIndex, manual: boolean): { values: number[][]; why: string } | undefined {
  const expr = d.colFormulas?.[col]?.expr;
  if (!expr) return undefined;
  const read = referencedColumns(expr).letters.filter((l) => l !== "x" && /^[A-Z]+$/.test(l)).map(index).filter((c) => errors.rowsOf(c).length > 0);
  if (!read.length) return undefined;
  const bad = new Set<number>();
  const alt = values.map((row) => row.slice());
  for (const c of read)
    for (const r of errors.rowsOf(c)) {
      alt[r][c] = 0;
      bad.add(r);
    }
  const again = calcColumnFormulas({ ...work, data: { ...work.data, values: alt } }, manual, col).data.values;
  const moved = values.some((row, r) => !bad.has(r) && !Object.is(row[col], again[r][col]) && !(Number.isNaN(row[col]) && Number.isNaN(again[r][col])));
  if (!moved) return undefined;
  const first = read.map((c) => ({ c, hit: errors.first(c, 0, Infinity)! })).sort((a, b) => a.hit.row - b.hit.row || a.c - b.c)[0];
  const why = `${passedOn(addressOf(first.c, first.hit.row), first.hit.why)} (this formula combines rows, so the whole column is that error)`;
  return { values: values.map((row) => Object.assign(row.slice(), { [col]: Number.NaN })), why };
}
