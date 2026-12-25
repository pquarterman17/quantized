// Set Column Values (gap audit 4, G3) — the pure half of the dialog
// (components/Stage/worksheet/SetColumnValuesDialog.tsx) and its apply (store/setColumnValuesRun.ts):
// what a target column is, the row range, the live preview, and the
// function / column / operator browsers' entries. Lazy, with the dialog.
//
// Where the result goes, and whether the formula is KEPT:
//   - a new column, or an existing computed (ƒx) column: the formula is the
//     column. It is stored on it, recalculated whenever its inputs change, and
//     reopening this dialog on the column edits it. A row range is part of
//     that stored formula, spelled out where the user can read it:
//     `if(row() >= 3 and row() <= 9, <formula>, nan)` — reopening the dialog
//     reads the range back out of it.
//   - an existing data column: the formula is kept on it with a recalculation
//     choice (automatic, when asked, never; lib/columnFormulas.ts), or its
//     values are written once into the rows of a range — one undo step. X holds
//     values only.
//
// The preview and the apply run the SAME evaluation (`evaluateFormula`), so a
// value the preview shows is the value that gets written.

import { STAT_ENTRIES } from "./formulaStatHelp";
import { isCategoricalChannel } from "./categorical";
import { parseExpr, printExpr, type Node } from "./derivedExprAst";
import { resolveFits } from "./derivedFitRefs";
import { FIT_CALL_RE } from "./fitCallPattern";
import { applyFormulasWithErrors, baseColumns, channelLetter } from "./formula";
import { COMPLEX_ENTRIES } from "./formulaComplexHelp";
import { DIST_ENTRIES } from "./formulaDistHelp";
import { WAVE2_ENTRIES } from "./formulaWave2Help";
import { resolveColumnNames } from "./formulaColumnNames";
import { editRefusalNotice, isRederived } from "./rederived";
import { readsOnlyExistingColumns, type BlankRows } from "./evaluationProblem";
import { linkSheets } from "./sheetRefs";
import type { Dataset } from "./types";

export type ScvTarget = { kind: "new" } | { kind: "column"; col: number };

export type TargetKind = "new" | "computed" | "data" | "x" | "categorical" | "readonly" | "loading";

/** Value columns before the computed ones. */
export const baseCountOf = (ds: Dataset): number => ds.data.labels.length - (ds.formulas?.length ?? 0);

/** What `target` is, or why nothing can be written to it now: a book whose
 *  full data is still loading (its row count and rows are the preview's), or a
 *  data column of a sheet that is rebuilt from its source. */
export function targetKind(ds: Dataset, target: ScvTarget): TargetKind {
  if (ds.pending != null) return "loading";
  if (target.kind === "new") return "new";
  if (target.col >= baseCountOf(ds)) return "computed";
  if (isRederived(ds)) return "readonly";
  if (target.col < 0) return "x";
  return isCategoricalChannel(ds.data, target.col) ? "categorical" : "data";
}

/** Can Apply write to a target of this kind? */
export const writable = (kind: TargetKind): boolean => kind !== "categorical" && kind !== "readonly" && kind !== "loading";

/** What applying does to this target, in words the dialog shows. */
export function targetNote(kind: TargetKind, ds: Dataset): string {
  switch (kind) {
    case "new":
      return "Adds a computed column. The formula stays on it and recalculates when its inputs change.";
    case "computed":
      return "Replaces this column's formula. It stays on the column and recalculates when its inputs change.";
    case "categorical":
      return "This is a categorical column; its cells are level codes. Write the formula to a new column instead.";
    case "readonly":
      return editRefusalNotice(ds);
    case "loading":
      return "The full data of this book is still loading, so its rows are not known yet. Apply is available as soon as it has loaded.";
    default:
      return "Writes the formula's values into this column (one undo step); choose above whether the formula stays on it and recalculates. Excluded rows are calculated like the others, and a text column cannot hold a formula.";
  }
}

export interface RowRange {
  /** 1-based, inclusive — the grid's row numbers. */
  from: number;
  to: number;
}

/** The range typed as From / To (blank = the first / last row), or why not. */
export function parseRange(fromText: string, toText: string, rows: number): RowRange | { error: string } {
  if (rows === 0) return { error: "the worksheet has no rows — Set row count first" };
  const read = (text: string, blank: number, what: string): number | string => {
    const t = text.trim();
    if (t === "") return blank;
    const v = Number(t);
    if (!Number.isInteger(v)) return `${what} row must be a whole number`;
    if (v < 1 || v > rows) return `${what} row must be between 1 and ${rows}`;
    return v;
  };
  const from = read(fromText, 1, "From");
  const to = read(toText, rows, "To");
  if (typeof from === "string") return { error: from };
  if (typeof to === "string") return { error: to };
  if (to < from) return { error: "To must not be before From" };
  return { from, to };
}

const isFull = (r: RowRange, rows: number): boolean => r.from <= 1 && r.to >= rows;

type RangeIf = Extract<Node, { k: "if" }>;

/** The [from, to] of a range wrapper `if(row() >= a and row() <= b, f, nan)`,
 *  read from the syntax TREE, so it survives any respacing (a column delete
 *  re-serialises formulas token by token), or null when `n` is not one. */
function rangeOf(n: Node): { from: number; to: number; inner: Node } | null {
  if (n.k !== "if" || n.b.k !== "const" || n.b.name !== "nan" || n.c.k !== "and") return null;
  const bound = (c: Node, op: string): number | null =>
    c.k === "cmp" && c.op === op && c.a.k === "row" && c.b.k === "num" && Number.isInteger(c.b.v) ? c.b.v : null;
  const from = bound(n.c.a, ">=");
  const to = bound(n.c.b, "<=");
  return from === null || to === null ? null : { from, to, inner: (n as RangeIf).a };
}

/** A stored formula read back into the formula and range the dialog shows. */
export function unwrapRange(stored: string): { expr: string; from: string; to: string } {
  const plain = { expr: stored, from: "", to: "" };
  let tree: Node;
  try {
    tree = parseExpr(stored);
  } catch {
    return plain;
  }
  const r = rangeOf(tree);
  return r ? { expr: innerText(stored, r.inner), from: String(r.from), to: String(r.to) } : plain;
}

const WRAP_HEAD = /^\s*if\s*\(\s*row\s*\(\s*\)\s*>=\s*\d+\s*and\s*row\s*\(\s*\)\s*<=\s*\d+\s*,/;
const WRAP_TAIL = /,\s*nan\s*\)\s*$/;

/** The wrapped formula as the user TYPED it. Printing the tree would show a `let(...)` in its
 *  expanded form (the tree parser substitutes bound names), so the text between the wrapper's
 *  head and tail is taken instead, and used only when it parses to the very tree `inner`. */
function innerText(stored: string, inner: Node): string {
  const head = WRAP_HEAD.exec(stored);
  const tail = WRAP_TAIL.exec(stored);
  if (head && tail && tail.index > head[0].length) {
    const text = stored.slice(head[0].length, tail.index).trim();
    try {
      if (printExpr(parseExpr(text)) === printExpr(inner)) return text;
    } catch {
      /* fall through to the printed tree */
    }
  }
  return printExpr(inner);
}

/** The formula a computed column stores for `expr` over `range`. A formula
 *  that already carries a range has it REPLACED, never nested inside the new
 *  one (nesting would intersect the two ranges). */
export function wrapRange(expr: string, range: RowRange, rows: number): string {
  const inner = unwrapRange(expr).expr;
  return isFull(range, rows) ? inner : `if(row() >= ${range.from} and row() <= ${range.to}, ${inner}, nan)`;
}

/** Do two formulas parse to the same tree (spacing and redundant brackets aside)? */
export function sameFormula(a: string, b: string): boolean {
  try {
    return printExpr(parseExpr(a)) === printExpr(parseExpr(b));
  } catch {
    return a.trim() === b.trim();
  }
}

/** `blank`: the rows that failed per cell (values hold NaN there); see lib/evaluationProblem.ts. */
export type Evaluation = { values: number[]; error?: undefined; argument?: undefined; blank?: BlankRows } | { values?: undefined; error: string; argument?: boolean; blank?: undefined };

/** Why a fit()/fitval() call in `expr` cannot be resolved against `ds`'s saved fit, or null. A static read of EVERY call
 *  in the text, taken branch or not (an `if` branch the data never takes is still a call the script would write), the
 *  same resolution the formula bar's analysis runs (lib/derivedColumn.ts). It does not depend on the data, so it refuses. */
function fitReferenceProblem(ds: Dataset, expr: string): string | null {
  if (!FIT_CALL_RE.test(expr)) return null;
  try {
    const r = resolveFits(ds, parseExpr(expr));
    return "error" in r ? r.error : null;
  } catch {
    return null; // an unparsable text keeps its own compile error
  }
}

/** `expr` evaluated over every row of `ds`, as a column appended after all of
 *  its columns — exactly what the apply writes. Fail closed: an unknown or
 *  ambiguous column, a broken sheet() link, or any row that fails to evaluate
 *  is an error, never a partial column. */
export function evaluateFormula(ds: Dataset, datasets: readonly Dataset[], expr: string, target?: ScvTarget): Evaluation {
  const text = expr.trim();
  if (!text) return { error: "type a formula" };
  let resolved: string;
  try {
    resolved = resolveColumnNames(text, ds.data.labels, ds.columnProps);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const linked = linkSheets(resolved, datasets, ds.id);
  if ("error" in linked) return { error: linked.error };
  const fitProblem = fitReferenceProblem(ds, resolved);
  if (fitProblem) return { error: fitProblem, argument: true };
  // A computed target sees only the columns BEFORE it, as it will once stored: not itself, not later ones.
  const col = target?.kind === "column" && target.col >= baseCountOf(ds) ? target.col : ds.data.labels.length;
  const scope = { ...ds, data: baseColumns(ds.data, ds.data.labels.length - col) };
  const { data, errors, argumentErrors, failedRows } = applyFormulasWithErrors(scope.data, [{ name: "(preview)", expr: resolved, sheets: linked.sheets, ranges: linked.ranges }]);
  const error = errors["(preview)"];
  const values = data.values.map((row) => row[row.length - 1]);
  const bad = failedRows?.["(preview)"];
  if (error && argumentErrors?.has("(preview)") !== true && bad && bad.count > 0 && readsOnlyExistingColumns(scope, resolved)) return { values, blank: { message: error, ...bad } };
  if (error) return { error, argument: argumentErrors?.has("(preview)") === true };
  return { values };
}

/** THE refusal of a constant-argument error (an even window, a negative order,
 *  a cutoff past Nyquist, a window longer than the sheet: lib/formulaArgError.ts):
 *  the reason, or null. Both entry points call it before anything is added or
 *  recorded: the formula bar (store/derivedColumnRun.ts) and, through
 *  `evaluateFormula`'s own refusal (a superset: it refuses every error), Set
 *  Column Values. A value-level error (a blank cell) is NOT refused here: the
 *  bar keeps its per-cell badge for those. */
export function constantArgumentRefusal(ds: Dataset, datasets: readonly Dataset[], expr: string): string | null {
  const ev = evaluateFormula(ds, datasets, expr);
  return ev.error !== undefined && ev.argument ? ev.error : null;
}

export interface PreviewRow {
  row: number; // 1-based
  before: number | null; // null: a new column has no current value
  after: number;
}

/** The first `limit` rows of the range: current value and new value. */
export function previewRows(ds: Dataset, target: ScvTarget, values: readonly number[], range: RowRange, limit = 8): PreviewRow[] {
  const out: PreviewRow[] = [];
  for (let r = range.from; r <= range.to && out.length < limit; r++) {
    const i = r - 1;
    const before = target.kind === "new" ? null : target.col < 0 ? ds.data.time[i] : (ds.data.values[i]?.[target.col] ?? NaN);
    out.push({ row: r, before, after: values[i] });
  }
  return out;
}

/** The dialog's "Into" choices: X, every column, then a new column. */
export function targetOptions(ds: Dataset, xName: string): { value: string; label: string }[] {
  const base = baseCountOf(ds);
  // A re-derived sheet's data columns are rebuilt from its source: not offered.
  const values = !isRederived(ds);
  return [
    ...(values ? [{ value: "-1", label: `X — ${xName || "X"} (values)` }] : []),
    ...ds.data.labels.flatMap((l, c) =>
      c >= base || values ? [{ value: String(c), label: `${channelLetter(c)} — ${l}${c >= base ? " (ƒx formula)" : isCategoricalChannel(ds.data, c) ? " (categorical)" : " (values)"}` }] : [],
    ),
    { value: "new", label: "New column (keeps the formula)" },
  ];
}

export interface InsertEntry {
  label: string;
  /** Inserted at the cursor; `|` marks where the cursor goes after (else the end). */
  text: string;
}

export const FUNCTION_ENTRIES: InsertEntry[] = [
  ...["sin", "cos", "tan", "exp", "ln", "log10", "sqrt", "abs"].map((f) => ({ label: `${f}(v)`, text: `${f}(|)` })),
  { label: "round(v, digits) — numpy: halves to even", text: "round(|, 2)" },
  { label: "floor(v, digits)", text: "floor(|, 2)" },
  { label: "ceil(v, digits)", text: "ceil(|, 2)" },
  { label: "erf(v)", text: "erf(|)" },
  { label: "erfc(v)", text: "erfc(|)" },
  { label: "gamma(v)", text: "gamma(|)" },
  { label: "lgamma(v) — log|Γ(v)|", text: "lgamma(|)" },
  ...DIST_ENTRIES,
  { label: "rnd(seed) — uniform in [0, 1)", text: "rnd(1)|" },
  { label: "normal(seed) — standard normal", text: "normal(1)|" },
  { label: "interp(v, X, Y) — look Y up along X", text: "interp(|, A, B)" },
  { label: "if(condition, a, b)", text: "if(|, , )" },
  { label: "row() — the row number", text: "row()|" },
  { label: "lag(A, k) — k rows back", text: "lag(|, 1)" },
  { label: "diff(A)", text: "diff(|)" },
  { label: "cumsum(A)", text: "cumsum(|)" },
  ...["mean", "sd", "median", "min", "max", "sum", "count"].map((f) => ({ label: `${f}(A) — whole column`, text: `${f}(|)` })),
  ...["mean", "sd", "median", "min", "max", "sum", "count"].map((f) => ({ label: `col_${f}(A, By…) — per group`, text: `col_${f}(|)` })),
  { label: `rng("Name") — a named range's rows, inside an aggregate: sum(rng("Name")); rng("Name", 2) is its 2nd column`, text: 'sum(rng("|"))' },
  { label: "col_rank(A, By…) — rank in group (ties: row order)", text: "col_rank(|)" },
  { label: "col_rank_avg / _min / _dense — tie modes", text: "col_rank_avg(|)" },
  { label: "col_score(A, By…) — z-score in group", text: "col_score(|)" },
  ...STAT_ENTRIES,
  ...WAVE2_ENTRIES,
  ...COMPLEX_ENTRIES,
  { label: "len(text) — characters", text: 'len(col("|"))' },
  { label: "contains(text, sub) — 1 / 0", text: 'contains(col("|"), "")' },
  { label: "startswith / endswith(text, sub)", text: 'startswith(col("|"), "")' },
  { label: "find(text, sub) — 1-based position, 0 = none", text: 'find(col("|"), "")' },
  { label: "num(text) — text to number, blank if not one", text: 'num(col("|"))' },
  { label: "regex_match(text, pattern) — 1 / 0", text: 'regex_match(col("|"), "")' },
  { label: "num(regex_extract(text, pattern, group))", text: 'num(regex_extract(col("|"), "(\\d+)K", 1))' },
  { label: "upper / lower / trim(text) — inside len, num, contains…", text: 'len(upper(col("|")))' },
  { label: "left / right(text, n), mid(text, start, n)", text: 'len(left(col("|"), 3))' },
  { label: "concat(a, b, …), replace(text, old, new)", text: 'len(concat(col("|"), "-"))' },
  { label: "str(v, format) — number to text, e.g. \"%.2f\"", text: "len(str(|, \"%.2f\"))" },
  { label: "parse_date(text) — ISO 8601 to epoch seconds", text: 'parse_date(col("|"))' },
  ...["year", "month", "day", "hour", "minute", "second"].map((f) => ({ label: `${f}(t) — of epoch seconds, UTC`, text: `${f}(|)` })),
  { label: "weekday(t) — 1 = Sunday … 7", text: "weekday(|)" },
  { label: "dayofyear(t)", text: "dayofyear(|)" },
  { label: "make_date(y, m, d, hh, mi, ss) — epoch seconds", text: "make_date(|, 1, 1)" },
  { label: "datediff(a, b, unit) — second…week, month, year", text: 'datediff(|, , "day")' },
  { label: 'datedif(d1, d2, "D"|"M"|"Y") — whole days / months / years', text: 'datedif(|, , "Y")' },
  { label: "weeknum(d, n1, n2) — week of the year (n1: 1 Sun / 2 Mon start; n2: 0 Jan-1 week / 2 ISO-style)", text: "weeknum(|)" },
  { label: "quarter(d) — 1 to 4", text: "quarter(|)" },
  { label: "monthname(d, n) — text: 3 = Dec, 0 = December, 1 = D; inside len(), contains() …", text: "len(monthname(|))" },
  { label: "weekdayname(d, n) — text: 3 = Thu, 0 = Thursday, 1 = T, -1 = THU", text: "len(weekdayname(|))" },
  ...["rowmean", "rowsd", "rowsum"].map((f) => ({ label: `${f}(A, B, …) — across columns`, text: `${f}(|)` })),
];

export const OPERATOR_ENTRIES: InsertEntry[] = [
  ["+", " + "],
  ["−", " - "],
  ["×", " * "],
  ["÷", " / "],
  ["power ^", "^"],
  ["floor division //", " // "],
  ["remainder %", " % "],
  ["( )", "(|)"],
  ["==", " == "],
  ["!=", " != "],
  ["<", " < "],
  ["<=", " <= "],
  [">", " > "],
  [">=", " >= "],
  ["and", " and "],
  ["or", " or "],
  ["not", "not "],
  ["c ? a : b", " ? | : "],
  ["pi", "pi"],
  ["nan (blank)", "nan"],
].map(([label, text]) => ({ label, text }));

/** The column browser: x and every column letter, named. */
export function columnEntries(ds: Dataset, xName: string): InsertEntry[] {
  return [{ label: `x — ${xName || "X"}`, text: "x" }, ...ds.data.labels.map((l, c) => ({ label: `${channelLetter(c)} — ${l}`, text: channelLetter(c) }))];
}

/** `entry` inserted into `text` over the selection [start, end): the new text
 *  and where the cursor goes. */
export function insertAt(text: string, start: number, end: number, entry: InsertEntry): { text: string; caret: number } {
  // The FIRST "|" is the caret marker; any later "|" is literal text.
  const mark = entry.text.indexOf("|");
  const plain = mark < 0 ? entry.text : entry.text.slice(0, mark) + entry.text.slice(mark + 1);
  const next = text.slice(0, start) + plain + text.slice(end);
  return { text: next, caret: start + (mark < 0 ? plain.length : mark) };
}
