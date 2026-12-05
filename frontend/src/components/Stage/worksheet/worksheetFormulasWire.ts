// The cell formulas of an exported worksheet, laid out for io/table_export.py: `.xlsx` carries a formula as a real Excel formula,
// but ONLY when Excel computes the same thing at the same addresses; otherwise the cell keeps its value. Excel computes the same
// thing when (1) the formula uses just numbers, references of its own sheet, `+ - * / ^`, parentheses and a few functions both
// evaluate alike (the closed list below; `**`, `%`, `//`, comparisons, text and every other function are left out), (2) every
// row and column it reads is in the file, in order and with no gap (rows left out, such as masked ones, break the addresses),
// and (3) every cell it reads, and the cell itself, holds a number (a blank is NaN here, which propagates, and 0 in Excel).
// The text on the wire numbers DATA rows from 1; the writer adds the header rows (the preamble and the Long Name, Units and
// Comments rows), which is what moves every address. Pure.

import { colToLetters, scanRefs, type CellFormulas } from "../../../lib/cellFormulaRefs";
import { CELL_FORMULAS_KEY } from "../../../lib/rowSidecars";
import type { Dataset } from "../../../lib/types";
import { worksheetTableColumns } from "./worksheetTable";

export interface TableFormulaWire {
  row: number;
  col: number;
  text: string;
}

const FUNCTIONS: Record<string, string> = { sum: "SUM", mean: "AVERAGE", min: "MIN", max: "MAX", abs: "ABS", sqrt: "SQRT", exp: "EXP", sin: "SIN", cos: "COS", tan: "TAN" };
const OUTSIDE = /^(?:\s|[0-9.]|[eE](?=[+-]?\d)|[-+*/^(),]|__\d+__|[a-z]+(?=\())+$/;

export function worksheetFormulasWire(ds: Dataset, rows: readonly number[], skipDisregard = false): TableFormulaWire[] {
  const cf = ds.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  if (!cf) return [];
  const rowAt = new Map(rows.map((r, i) => [r, i]));
  const colAt = new Map<number, number>();
  worksheetTableColumns(ds, skipDisregard).forEach((plan, i) => plan.channel !== undefined && colAt.set(plan.channel, i));
  const finite = (r: number, c: number): boolean => Number.isFinite(ds.data.values[r]?.[c]);
  const out: TableFormulaWire[] = [];
  for (const [c, byRow] of Object.entries(cf)) {
    for (const [r, text] of Object.entries(byRow)) {
      const row = rowAt.get(Number(r));
      const col = colAt.get(Number(c));
      if (row === undefined || col === undefined || !finite(Number(r), Number(c))) continue;
      const wire = excelText(ds, text, rowAt, colAt, finite);
      if (wire) out.push({ row, col, text: wire });
    }
  }
  return out;
}

/** The Excel text of `text`, or null when Excel would not compute the same. */
function excelText(ds: Dataset, text: string, rowAt: Map<number, number>, colAt: Map<number, number>, finite: (r: number, c: number) => boolean): string | null {
  const body = text.slice(1);
  let out = "";
  let at = 0;
  for (const ref of scanRefs(body)) {
    if (ref.sheet !== undefined || ref.col < 0 || (ref.to && ref.to.col !== ref.col)) return null;
    const col = colAt.get(ref.col);
    const [r1, r2] = ref.to ? [Math.min(ref.row, ref.to.row), Math.max(ref.row, ref.to.row)] : [ref.row, ref.row];
    if (col === undefined || r2 >= ds.data.time.length) return null;
    const first = rowAt.get(r1);
    for (let r = r1; r <= r2; r++) {
      if (rowAt.get(r) !== (first ?? -9) + (r - r1) || !finite(r, ref.col)) return null; // in the file, in order, no gap; a number
    }
    const abs = (a: boolean): string => (a ? "$" : "");
    const from = `${abs(ref.colAbs)}${colToLetters(col)}${abs(ref.rowAbs)}${first! + 1}`;
    const to = ref.to ? `:${abs(ref.to.colAbs)}${colToLetters(col)}${abs(ref.to.rowAbs)}${rowAt.get(r2)! + 1}` : "";
    out += body.slice(at, ref.start) + from + to;
    at = ref.end;
  }
  out += body.slice(at);
  const rest = out.replace(/\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?/g, "__0__"); // references are checked; what is left must be numbers, operators and the closed functions
  if (!OUTSIDE.test(rest)) return null;
  if (powersDiffer(rest)) return null;
  for (const name of rest.match(/[a-z]+(?=\()/g) ?? []) if (!(name in FUNCTIONS)) return null;
  return "=" + out.replace(/[a-z]+(?=\()/g, (n) => FUNCTIONS[n]);
}

/** True when Excel could group the powers of `rest` otherwise than the app does (it reads -2^2 as (-2)^2 and 2^3^2 as
 *  (2^3)^2); errs on the side of true. */
function powersDiffer(rest: string): boolean {
  if (!rest.includes("^")) return false;
  let flat = rest.replace(/\s+/g, "").replace(/[eE][-+]/g, "e");
  if (/(?:^|[-+*/^(,])-/.test(flat)) return true;
  const chain = /\^[^-+*/^(),]*\^/;
  const group = /[a-z]*\(([^()]*)\)/;
  for (let m = group.exec(flat); m; m = group.exec(flat)) {
    if (chain.test(m[1])) return true;
    flat = flat.replace(m[0], "g");
  }
  return chain.test(flat);
}
