// The group table under a category axis (plan item 53, S57): a few rows of numbers (n, mean, SD, SE, median), one column per group, each
// column under its box. The screen and the export draw the SAME strings (the stage builds them once and posts them on the wire), so the two
// cannot disagree about a number; the one rule they share is how many columns fit (`tableStep`), pinned by `tests/fixtures/wire/axis_table.json`.
import type { BoxStat } from "./statstage";

import { TABLE_ROWS, cleanTableRows, type TableRow } from "./axisTableRows";

export { TABLE_ROWS, cleanTableRows, type TableRow };
/** Short, so a row name always fits the margin left of the plot. */
export const TABLE_LABEL: Record<TableRow, string> = { n: "n", mean: "mean", sd: "SD", se: "SE", median: "med" };

export interface AxisTable {
  rows: { label: string; cells: string[] }[];
}

/** A number as a table cell: three significant digits, no exponent, whole numbers from 1000 up; "–" where there is none. */
export function fmtCell(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "\u2013";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1000) return String(Math.floor(v + 0.5));
  if (a < 0.001) return v < 0 ? "-<0.001" : "<0.001";
  return String(Number(v.toPrecision(3)));
}

const pick = (b: BoxStat, row: TableRow): number | undefined => (row === "n" ? b.n : row === "mean" ? b.mean : row === "sd" ? b.sd : row === "se" ? b.sem : b.median);

/** The table of `rows` over one stat per axis slot (null: an empty slot, `n` 0 and the rest "–"); null when no row is chosen. */
export function axisTable(rows: readonly TableRow[], stats: readonly (BoxStat | null)[]): AxisTable | null {
  if (!rows.length || !stats.length) return null;
  return {
    rows: rows.map((r) => ({
      label: TABLE_LABEL[r],
      cells: stats.map((b) => (b ? (b.n < 2 && (r === "sd" || r === "se") ? "\u2013" : fmtCell(pick(b, r))) : r === "n" ? "0" : "\u2013")),
    })),
  };
}

/** Every `step`-th column is drawn when the widest cell, with one character of air, is wider than a slot (`charW` = one character's width,
 *  `pitch` = one slot's width, both in one unit). 1 = all columns. */
export function tableStep(widestChars: number, charW: number, pitch: number): number {
  if (!(pitch > 0)) return 1;
  return Math.max(1, Math.ceil(((widestChars + 1) * charW) / pitch - 1e-9));
}

/** The caption's note on a table that shows fewer columns than there are groups (null: all shown). */
export const tableHint = (step: number): string | null => (step > 1 ? `table: 1 in ${step} groups` : null);

/** The widest cell of `table`, in characters. */
export const widestCell = (table: AxisTable): number => Math.max(1, ...table.rows.flatMap((r) => r.cells.map((c) => Array.from(c).length)));
