// The cell formulas of an exported worksheet, laid out for io/table_export.py: `.xlsx` carries a formula as a real Excel formula,
// but ONLY when Excel computes the same number from the cells THE FILE HOLDS; otherwise the cell keeps its value and the reason is
// counted for the export's summary. The cells of the file are not always the app's: a time of day is written as a fraction of a
// day, a date as a day number, a category as its level name, and a merged block keeps its first cell only. So a formula is judged
// on the FINAL columns (`final`, exactly what is sent), never on the source values. It stays live when (1) it uses just numbers,
// references of its own sheet, `+ - * / ^`, parentheses and a few functions both evaluate alike (the closed list below; `**`, `%`,
// `//`, comparisons, text and every other function are left out), (2) every row and column it reads is in the file, in order and
// with no gap (rows left out, such as masked ones, break the addresses), (3) every cell it reads, whole ranges included, and the
// cell itself is a number in a plain number column (a blank is NaN here, which propagates, and 0 in Excel) and no merged block
// drops it, and (4) Excel's rules applied to those cells give the worksheet's number (excelFormulaEval.ts).
// The text on the wire numbers DATA rows from 1; the writer adds the header rows (the preamble and the Long Name, Units and
// Comments rows), which is what moves every address. Pure.

import type { TableColumnWire } from "../../../lib/api/worksheetExport";
import { colToLetters, letterToCol, scanRefs, type CellFormulas } from "../../../lib/cellFormulaRefs";
import { CELL_FORMULAS_KEY } from "../../../lib/rowSidecars";
import type { Dataset } from "../../../lib/types";
import { excelResult, FORMULA_TOLERANCE } from "./excelFormulaEval";
import { worksheetTableColumns } from "./worksheetTable";

export interface TableFormulaWire {
  row: number;
  col: number;
  text: string;
}

/** Why a formula is written as its value, in the words of the export's summary. */
export const FIXED_REASONS = {
  blank: "no number as the result",
  ownColumn: "in a column written as dates, times or text",
  ownMerge: "inside a merged block, which keeps only its first cell",
  otherSheet: "reads the X column or another sheet",
  notInFile: "reads a cell left out of the file",
  blankCell: "reads a blank cell",
  readsColumn: "reads a column written as dates, times or text",
  readsMerge: "reads a cell dropped by a merged block",
  grammar: "uses something Excel may read differently",
  differs: "Excel may compute another number",
} as const;
export type FixedReason = keyof typeof FIXED_REASONS;

/** The formulas that go to the file as formulas, and how many keep their value, by reason. Formulas in rows or columns the
 *  file does not have are in neither. */
export interface FormulaPlan {
  live: TableFormulaWire[];
  fixed: Partial<Record<FixedReason, number>>;
}

/** What the file will hold: the columns as sent and the merged blocks as sent (exported data coordinates). */
export interface FinalTable {
  columns: readonly TableColumnWire[];
  merges?: readonly (readonly [number, number, number, number])[];
}

const FUNCTIONS: Record<string, string> = { sum: "SUM", mean: "AVERAGE", min: "MIN", max: "MAX", abs: "ABS", sqrt: "SQRT", exp: "EXP", sin: "SIN", cos: "COS", tan: "TAN" };
const OUTSIDE = /^(?:\s|[0-9.]|[eE](?=[+-]?\d)|[-+*/^(),]|__\d+__|[a-z]+(?=\())+$/;

export function worksheetFormulasWire(ds: Dataset, rows: readonly number[], final: FinalTable, skipDisregard = false): FormulaPlan {
  const plan: FormulaPlan = { live: [], fixed: {} };
  const cf = ds.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  if (!cf) return plan;
  const rowAt = new Map(rows.map((r, i) => [r, i]));
  const colAt = new Map<number, number>();
  worksheetTableColumns(ds, skipDisregard).forEach((p, i) => p.channel !== undefined && colAt.set(p.channel, i));
  const file: FileCells = { ds, rowAt, colAt, columns: final.columns, dropped: droppedCells(final.merges ?? []) };
  for (const [c, byRow] of Object.entries(cf)) {
    for (const [r, text] of Object.entries(byRow)) {
      const row = rowAt.get(Number(r));
      const col = colAt.get(Number(c));
      if (row === undefined || col === undefined) continue;
      // A masked cell is blank to the app though the file shows its number: it stays a number there.
      const got = Number.isFinite(ds.data.values[Number(r)]?.[Number(c)]) ? excelText(file, text, row, col) : "blank";
      if (typeof got === "string") plan.fixed[got] = (plan.fixed[got] ?? 0) + 1;
      else plan.live.push({ row, col, text: got.text });
    }
  }
  return plan;
}

/** `3 live formulas, 2 written as values (1: reads a blank cell; 1: ...)`, or "" when the exported sheets hold no formula. */
export function formulaSummary(plans: readonly FormulaPlan[]): string {
  const live = plans.reduce((n, p) => n + p.live.length, 0);
  const by = (Object.keys(FIXED_REASONS) as FixedReason[]).map((k) => [k, plans.reduce((n, p) => n + (p.fixed[k] ?? 0), 0)] as const).filter(([, n]) => n > 0);
  const fixed = by.reduce((n, [, k]) => n + k, 0);
  if (live + fixed === 0) return "";
  const kept = fixed ? `, ${fixed} written as ${fixed === 1 ? "a value" : "values"} (${by.map(([k, n]) => `${n}: ${FIXED_REASONS[k]}`).join("; ")})` : "";
  return `${live} live formula${live === 1 ? "" : "s"}${kept}`;
}

interface FileCells {
  ds: Dataset;
  rowAt: ReadonlyMap<number, number>;
  colAt: ReadonlyMap<number, number>;
  columns: readonly TableColumnWire[];
  dropped: ReadonlySet<string>;
}

const cellKey = (row: number, col: number): string => `${row},${col}`;

/** The cells a merged block drops: all but its first. */
function droppedCells(merges: readonly (readonly [number, number, number, number])[]): Set<string> {
  const out = new Set<string>();
  for (const [r0, c0, r1, c1] of merges) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r !== r0 || c !== c0) out.add(cellKey(r, c));
  return out;
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The Excel text of `text`, whose own cell is (`row`, `col`) of the file, or why Excel would not compute the same. */
function excelText(file: FileCells, text: string, row: number, col: number): { text: string } | FixedReason {
  const { ds, rowAt, colAt, columns, dropped } = file;
  if (columns[col].kind !== "number") return "ownColumn";
  const shown = columns[col].cells[row];
  if (!isNumber(shown)) return "blank";
  if (dropped.has(cellKey(row, col))) return "ownMerge";
  const body = text.slice(1);
  let out = "";
  let at = 0;
  for (const ref of scanRefs(body)) {
    if (ref.sheet !== undefined || ref.col < 0) return "otherSheet";
    if (ref.to && ref.to.col !== ref.col) return "grammar";
    const c = colAt.get(ref.col);
    const [r1, r2] = ref.to ? [Math.min(ref.row, ref.to.row), Math.max(ref.row, ref.to.row)] : [ref.row, ref.row];
    const first = rowAt.get(r1);
    if (c === undefined || first === undefined || r2 >= ds.data.time.length) return "notInFile";
    if (columns[c].kind !== "number") return "readsColumn";
    for (let r = r1; r <= r2; r++) {
      if (rowAt.get(r) !== first + (r - r1)) return "notInFile"; // in the file, in order, no gap
      if (!isNumber(columns[c].cells[first + (r - r1)]) || !Number.isFinite(ds.data.values[r]?.[ref.col])) return "blankCell"; // a masked cell is a number in the file and a blank to the formula
      if (dropped.size && dropped.has(cellKey(first + (r - r1), c))) return "readsMerge";
    }
    const abs = (a: boolean): string => (a ? "$" : "");
    const from = `${abs(ref.colAbs)}${colToLetters(c)}${abs(ref.rowAbs)}${first + 1}`;
    const to = ref.to ? `:${abs(ref.to.colAbs)}${colToLetters(c)}${abs(ref.to.rowAbs)}${first + (r2 - r1) + 1}` : "";
    out += body.slice(at, ref.start) + from + to;
    at = ref.end;
  }
  out += body.slice(at);
  const rest = out.replace(/\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?/g, "__0__"); // references are checked; what is left must be numbers, operators and the closed functions
  if (!OUTSIDE.test(rest) || /\*\s*\*|\/\s*\//.test(rest) || powersDiffer(rest)) return "grammar";
  for (const name of rest.match(/[a-z]+(?=\()/g) ?? []) if (!Object.hasOwn(FUNCTIONS, name)) return "grammar";
  const wire = "=" + out.replace(/[a-z]+(?=\()/g, (n) => FUNCTIONS[n]).replace(/\s/g, " "); // the writer reads a plain space only
  const excel = excelResult(wire, (a, b) => {
    const [c, from] = address(a);
    return columns[c].cells.slice(from, (b ? address(b)[1] : from) + 1) as number[]; // every one checked above
  });
  return excel !== null && Math.abs(excel - shown) <= FORMULA_TOLERANCE * Math.abs(shown) ? { text: wire } : "differs";
}

/** The file column and 0-based data row of an address on the wire (`$B$2`). */
function address(ref: string): [number, number] {
  const [, letters, digits] = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref) as RegExpExecArray;
  return [letterToCol(letters), Number(digits) - 1];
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
