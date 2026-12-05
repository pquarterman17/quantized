// A DATA column that keeps its formula (worksheet audit W18). `Dataset.formulas` already holds computed columns, which
// sit after every data column and always recalculate. This is the other half: a column of the data itself (a channel
// before the computed ones) carries a formula and a recalculation choice, as Origin's Set Column Values does:
//   auto    recalculated whenever a column it reads changes, by any path (edit, paste, import again, undo, redo,
//           row insert and delete, sort, a missing-value code, a column insert or delete). The default for a formula
//           set from now on.
//   manual  recalculated only when the user asks (Recalculate on the column's menu).
//   never   the formula stays on the column as its description and is never run again.
// The values stay in `data.values` like any column's, so plots, fits and statistics read them with no change; only
// the evaluator lives elsewhere (lib/columnFormulaRun.ts, lazy). A column reads DATA columns of its own worksheet
// only: a computed column comes after it and may itself read this one. Excluded rows are calculated like every
// other row (the formula sees the whole sheet, as a computed column's does; the exclusion still hides them from
// analysis), and a Text column cannot hold a formula; a formula reading one sees a blank (missing) there.

import { channelLetter } from "./formula";
import { referencedColumns } from "./formulaParser";

export type ColFormulaMode = "auto" | "manual" | "never";

export interface ColumnFormula {
  expr: string;
  mode: ColFormulaMode;
}

export type ColumnFormulas = Record<number, ColumnFormula>;

export const COL_FORMULA_MODES: readonly { value: ColFormulaMode; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "manual", label: "When asked" },
  { value: "never", label: "Never" },
];

/** The header text of a kept formula: `ƒ = expr · automatic` (the first line of the Comments row, and the F(x) label row). */
export function keptFormulaText(f: ColumnFormula): string {
  return `ƒ = ${f.expr} · ${COL_FORMULA_MODES.find((m) => m.value === f.mode)?.label.toLowerCase() ?? f.mode}`;
}

/** What a saved file holds, kept when it is well formed: in-range channels only, a known mode, a non-empty text. */
export function sanitizeColumnFormulas(raw: unknown, width: number): ColumnFormulas | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: ColumnFormulas = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const c = Number(k);
    const f = v as { expr?: unknown; mode?: unknown } | null;
    if (!Number.isInteger(c) || c < 0 || c >= width || !f || typeof f.expr !== "string" || !f.expr.trim() || f.expr.length > 4000) continue;
    out[c] = { expr: f.expr, mode: f.mode === "auto" || f.mode === "manual" ? f.mode : "never" };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The columns among `cols` whose formula an edit would fight: an automatic or "when asked" one ("never" is never run). */
export const formulaColumnsAmong = (colFormulas: ColumnFormulas | undefined, cols: readonly number[]): number[] =>
  cols.filter((c) => colFormulas?.[c] !== undefined && colFormulas[c].mode !== "never");

/** Why `expr` cannot stay as column `col`'s formula (so Set Column Values writes values once), or null: it reads the
 *  column itself (an in-place conversion such as `A * 1e-4` into A), another worksheet or a named range. */
export function keptFormulaBlock(expr: string, col: number): string | null {
  if (referencedColumns(expr).letters.includes(channelLetter(col))) return "It reads this column itself, so its values are written once.";
  if (/\b(sheet|rng)\s*\(/.test(expr)) return "It reads another worksheet or a named range, so its values are written once.";
  return null;
}

/** Why `cols` of `ds` cannot be written by a command that has no question to ask, or null: a column that recalculates. */
export function keptRefusal(ds: { colFormulas?: ColumnFormulas; data: { labels: string[] } }, cols: readonly number[], doing: string): string | null {
  const hit = formulaColumnsAmong(ds.colFormulas, cols);
  if (hit.length === 0) return null;
  return `${hit.map((c) => `"${ds.data.labels[c]}"`).join(", ")} ${hit.length === 1 ? "is" : "are"} calculated from a formula: remove it (the header menu) or set it to never before ${doing}`;
}
