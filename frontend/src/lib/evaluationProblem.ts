// The ONE reading of a formula evaluation's per-cell failures, for Set Column Values (the dialog and
// store/setColumnValuesRun.ts). A constant-argument error refuses everywhere (constantArgumentRefusal). A per-cell
// error (a column argument that is invalid on some rows: `round(A, B - 3.5)`) is the same formula column the formula
// bar adds, with per-cell blanks and its badge, so a NEW column accepts it; an overwrite of an existing column
// would write blanks over real values, so it refuses and names the failing rows.

import { columnsRead, parseExpr } from "./derivedExprAst";
import { channelIndexOf } from "./formulaRename";
import type { Evaluation, ScvTarget } from "./setColumnValues";
import type { Dataset } from "./types";

/** Can a row failure of `expr` be a per-cell blank? True when every column it reads exists in `ds` (and it is not complex).
 *  The formula bar refuses a missing column ("there is no column Q",
 *  lib/derivedColumn.ts), so a row failing with an unknown variable is a structural error, never a per-cell blank. */
export function readsOnlyExistingColumns(ds: Dataset, expr: string): boolean {
  // A complex formula's errors (atan of a complex value...) hold for every row and are refused here, as they always were.
  if (/(complex|polar)[ ]*[(]/.test(expr)) return false;
  try {
    return [...columnsRead(parseExpr(expr))].every((l) => {
      const idx = channelIndexOf(l);
      return l === "x" || (idx !== null && idx < ds.data.labels.length);
    });
  } catch {
    return false;
  }
}

/** The rows (1-based worksheet rows) whose evaluation threw, with the first error's text. */
export interface BlankRows {
  message: string;
  count: number;
  /** The first few failing rows. */
  rows: number[];
}

const rowsText = (b: BlankRows): string => `row${b.rows.length === 1 ? "" : "s"} ${b.rows.join(", ")}${b.count > b.rows.length ? ` and ${b.count - b.rows.length} more` : ""}`;

/** Why `ev` cannot be applied to `target`, or null. */
export function evaluationProblem(ev: Evaluation, target: ScvTarget): string | null {
  if (ev.error !== undefined) return ev.error;
  if (ev.blank && target.kind !== "new") return `${ev.blank.message} (${rowsText(ev.blank)}), so writing it into an existing column would blank those rows. Write it to a new column to keep the per-cell blanks.`;
  return null;
}

/** What a new column with per-cell blanks says before it is added, or null. */
export function blankNote(ev: Evaluation): string | null {
  return ev.blank ? `${ev.blank.message} in ${rowsText(ev.blank)}: those cells will be blank, with the column's error badge.` : null;
}
