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
import { EXTENSION_PENDING } from "./formulaExt";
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

/** Is `m` one of the three recalculation choices? */
export const isColFormulaMode = (m: unknown): m is ColFormulaMode => m === "auto" || m === "manual" || m === "never";

/** What a saved file holds, kept when it is well formed: in-range channels only, a known mode, a non-empty text. */
export function sanitizeColumnFormulas(raw: unknown, width: number): ColumnFormulas | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: ColumnFormulas = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const c = Number(k);
    const f = v as { expr?: unknown; mode?: unknown } | null;
    if (!Number.isInteger(c) || c < 0 || c >= width || !f || typeof f.expr !== "string" || !f.expr.trim() || f.expr.length > 4000) continue;
    out[c] = { expr: f.expr, mode: isColFormulaMode(f.mode) ? f.mode : "never" };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The columns among `cols` whose formula an edit would fight: an automatic or "when asked" one ("never" is never run). */
export const formulaColumnsAmong = (colFormulas: ColumnFormulas | undefined, cols: readonly number[]): number[] =>
  cols.filter((c) => colFormulas?.[c] !== undefined && colFormulas[c].mode !== "never");

/** The letters a kept formula reads (empty for a text that does not parse). */
export const columnFormulaDeps = (f: ColumnFormula): string[] => referencedColumns(f.expr).letters;

/** Why `expr` cannot stay as column `col`'s formula (so Set Column Values writes values once), or null: it reads the
 *  column itself (an in-place conversion such as `A * 1e-4` into A), another worksheet or a named range. */
export function keptFormulaBlock(expr: string, col: number): string | null {
  if (referencedColumns(expr).letters.includes(channelLetter(col))) return "It reads this column itself, so its values are written once.";
  if (/\b(sheet|rng)\s*\(/.test(expr)) return "It reads another worksheet or a named range, so its values are written once.";
  return null;
}

/** The errors in `d.formulaErrors` that belong to kept columns (keyed by label): a label that is a kept column's and not a
 *  computed column's. Computed columns' errors come from their own pass alone, so one never outlives the fix. */
export function keptErrorsOf(d: { formulaErrors?: Record<string, string>; colFormulas?: ColumnFormulas; formulas?: readonly { name: string }[]; data: { labels: string[] } }): Record<string, string> {
  const own = new Set(Object.keys(d.colFormulas ?? {}).map((c) => d.data.labels[Number(c)]));
  return Object.fromEntries(Object.entries(d.formulaErrors ?? {}).filter(([k]) => own.has(k) && !d.formulas?.some((f) => f.name === k)));
}

/** Why `cols` of `ds` cannot be written by a command that has no question to ask, or null: a column that recalculates. */
export function keptRefusal(ds: { colFormulas?: ColumnFormulas; data: { labels: string[] } }, cols: readonly number[], doing: string): string | null {
  const hit = formulaColumnsAmong(ds.colFormulas, cols);
  if (hit.length === 0) return null;
  return `${hit.map((c) => `"${ds.data.labels[c]}"`).join(", ")} ${hit.length === 1 ? "is" : "are"} calculated from a formula: remove it (the header menu) or set it to never before ${doing}`;
}

/** The formula module has not loaded: a column that recalculates says so (recalculated when the module arrives, store/computedColumns.ts) instead of staying stale unmarked. */
export const waitForModule = <D extends { colFormulas?: ColumnFormulas; data: { labels: string[] }; formulaErrors?: Record<string, string> }>(d: D): D => {
  const cf = d.colFormulas ?? {};
  const waiting = Object.entries(cf).filter(([, f]) => f.mode !== "never").map(([c]) => d.data.labels[Number(c)]);
  return waiting.length ? { ...d, formulaErrors: { ...d.formulaErrors, ...Object.fromEntries(waiting.map((n) => [n, EXTENSION_PENDING])) } } : d;
};
