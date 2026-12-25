// Origin-like references for the worksheet formula language (worksheet audit
// #17). formula.ts sits at its line ceiling — and the eager bundle at its
// budget — so the new forms live here, in a LAZY chunk that registers itself
// with lib/formulaExt.ts on load, and plug into formula.ts's parser through
// the same `ParserOps` capability interface the row-aware forms use
// (lib/formulaRowFns.ts).
//
// What is added (every one was a syntax error before, so no formula that
// already parsed changes meaning):
//
//   col(A)               the same as A (a reference to A, for the column-shift
//                        rewrite and the dependency list alike).
//   col("Long Name")     the column whose NAME is "Long Name". Resolved to its
//                        letter when the formula is added (`resolveColumnNames`),
//                        so a later rename or move follows the column like any
//                        letter reference. Exact name first, then a
//                        case-insensitive match; a name more than one column
//                        carries is refused, listing the candidate letters.
//   c ? a : b            the conditional, exactly `if(c, a, b)` (formula.ts).
//   A[i]                 column A at row i — 1-BASED like the grid's row
//                        numbers (A[1] is the first row); `i` may be any
//                        expression (A[row() - 1] is the previous row). Out of
//                        range, or a non-integer i, is NaN.
//   sum(A[i:j])          an aggregate over rows i..j, 1-based and INCLUSIVE
//                        at both ends (A[1:10] is the first ten rows) — every
//                        aggregate (mean/sd/min/max/median/sum/count) takes a
//                        range. A range is only meaningful inside one. A
//                        range reaching outside rows 1..N, or running
//                        backwards, is an ERROR — never clamped.
//   cumsum(A)            running sum of A down to this row. A blank (NaN) cell
//                        adds nothing to the running total but is itself NaN.
//   sheet("Name", A)     column A (or x) of the worksheet named "Name", at the
//                        same row (NaN past its last row) — the simpler,
//                        documented form of Origin's [Book]Sheet!col(A). The
//                        name is what the formula SHOWS; it is LINKED to that
//                        worksheet by id when the formula is added, and
//                        follows it through renames, column changes, deletion
//                        (an error) and Append Project — lib/sheetRefs.ts. A
//                        formula reading another worksheet is recalculated when
//                        that worksheet changes (lib/recalc.ts edges).
//   A == "text"          text comparison: A categorical -> its row's LEVEL
//   col("T") != "text"   label; a text column (named with col("…")) -> its
//                        cell. Only == and != compare text (case-sensitive,
//                        surrounding spaces ignored); the result is 1/0, NaN
//                        for a missing categorical code.
//   rowmean(A, B, …)     row statistics ACROSS columns (worksheet audit #19):
//   rowsd rowmin rowmax  blank (NaN) cells are skipped; with none left the
//   rowsum rown          result is NaN (rown is then 0); rowsd is the sample
//                        SD (n − 1), NaN below 2 values.
//   erf erfc gamma       special functions, round(v, n), seeded rnd(seed) /
//   lgamma round rnd     normal(seed), and interp(v, X, Y) — gap audit 4 G3;
//   normal interp        each agrees with numpy/scipy (lib/formulaMath.ts,
//                        lib/formulaSpecial.ts).
//   let(n, v, …, e)      names bound inside the call (lib/formulaLet.ts); lookup /
//   xlookup match        lookup and reference (lib/formulaLookup.ts); erfinv beta
//   index offset …       digamma besselj … and the engineering/data functions
//                        (lib/formulaWave2.ts) — plan items 28 and 33.
//   len num contains …   text functions (lib/formulaText.ts) and year/month/…/
//   datediff parse_date  date-time functions (lib/formulaDate.ts) — G16.

import { maxOf, minOf } from "./arrayExtent";
import { channelLetter } from "./formula";
import { AGGREGATE_NAMES, computeAggregate, type AggregateName } from "./formulaAggregates";
import { registerFormulaExtension } from "./formulaExt";
import { canonicalFunctions } from "./formulaCanonical";
import { COMPLEX_OPS, REAL_COMPLEX_FUNCS } from "./formulaComplex";
import { letBoundTokens } from "./formulaLet";
import { tokenize } from "./formulaTokenize";
import type { FormulaFn, FormulaRowContext, SheetBinding, Tok } from "./formulaTypes";
import type { ParserOps } from "./formulaRowFns";
import { CONSTS } from "./formulaFuncs";
import { MATH_FUNCS } from "./formulaMath";
import { DATE_FUNCS, tryParseDateCall } from "./formulaDate";
import { DIST_FUNCS } from "./formulaDist";
import { argumentRefusal } from "./formulaArgChecks";
import { tryParseGroupAggCall } from "./formulaGroupAgg";
import { tryParseSpecialCall } from "./formulaSpecial";
import { tryParseSignalCall } from "./formulaSignal";
import { tryParseStatCall } from "./formulaStatCalls";
import { tryParseTextCall } from "./formulaText";
import { tryParseWave2Call, WAVE2_FUNCS } from "./formulaWave2";
import { textColumnEntries } from "./originTextColumnCells";
import { linkSheets, REMOVED_COLUMN, sheetColumnsRead, shiftSheetRefs } from "./sheetRefs";
import { rangeReader, refreshReaders, tryParseRangeCall } from "./formulaRanges";
import { installRangeSource } from "./rangeRefs";
import type { NamedRange } from "./namedRanges";
import { categoricalLevels } from "./categorical";
import { channelIndexOf } from "./formulaRename";
import { cellExtension, setCellSheetSource } from "./cellFormulaExt";
import { shortIndex } from "./columnShortNames";
import type { ColumnShorts } from "./formulaExt";
import { recalcAfterLoad } from "./columnFormulaRun";
import { mirrorLink } from "./mirrorColumn";
import type { ComputedColumn, DataStruct, Dataset } from "./types";

const isOp = (t: Tok | undefined, v: string): boolean => !!t && t.t === "op" && t.v === v;

// ── col("Long Name") -> letter ──────────────────────────────────────────

/** `expr` with every `col("Name")` naming a value column replaced by that
 *  column's letter. Unmatched names — a text column, or a typo the evaluator
 *  will then report — are left as written. THROWS when a name is shared by
 *  more than one column (exactly, or case-insensitively with no exact match):
 *  picking the first would silently compute from the wrong column. */
export function resolveColumnNames(typed: string, labels: readonly string[], props?: ColumnShorts): string {
  const expr = canonicalFunctions(typed); // `SUM(A)` is stored as `sum(A)`
  let toks: Tok[];
  try {
    toks = tokenize(expr);
  } catch {
    return expr; // the evaluator reports the syntax error itself
  }
  const edits: { from: number; to: number; text: string }[] = [];
  for (let i = 0; i + 3 < toks.length; i++) {
    const [t, open, name, close] = [toks[i], toks[i + 1], toks[i + 2], toks[i + 3]];
    if (!(t.t === "name" && t.v === "col" && isOp(open, "(") && name.t === "str" && isOp(close, ")"))) continue;
    const idx = shortIndex(props, labels.length, name.v) ?? indexOfName(labels, name.v);
    if (idx < 0 || t.p === undefined || close.p === undefined) continue;
    edits.push({ from: t.p, to: close.p + 1, text: channelLetter(idx) });
  }
  edits.push(...bareNameEdits(toks, labels, props));
  edits.sort((a, b) => a.from - b.from);
  let out = expr;
  for (const e of edits.reverse()) out = out.slice(0, e.from) + e.text + out.slice(e.to);
  return out;
}

/** A BARE long name (`Moment * 2`) stands for the column of that exact name
 *  when exactly one column has it (re-audit #17; Origin accepts the long
 *  name). Never rewritten: a letter (`A`, `AB` — letters win over a label
 *  spelled the same), `x`, a constant, a function call `name(…)`, and the
 *  column argument of `sheet("Name", L)`, which names the OTHER worksheet's
 *  column. Two columns with the name: THROWS, like col("Name"). */
function bareNameEdits(toks: readonly Tok[], labels: readonly string[], props?: ColumnShorts): { from: number; to: number; text: string }[] {
  const out: { from: number; to: number; text: string }[] = [];
  const bound = letBoundTokens(toks);
  toks.forEach((t, i) => {
    if (bound.has(i) || isOp(toks[i - 1], ".")) return; // a let() name, or fit(…).param
    if (t.t !== "name" || t.p === undefined || /^[A-Z]+$/.test(t.v) || ["x", "and", "or", "not"].includes(t.v) || Object.hasOwn(CONSTS, t.v)) return;
    if (isOp(toks[i + 1], "(") || (isOp(toks[i - 1], ",") && toks[i - 2]?.t === "str" && isOp(toks[i - 3], "(") && toks[i - 4]?.v === "sheet")) return;
    const short = shortIndex(props, labels.length, t.v); // a short name is the user's own choice for the column: it wins over a long name
    if (short !== undefined) return out.push({ from: t.p, to: t.p + t.v.length, text: channelLetter(short) });
    const hits = labels.flatMap((l, k) => (l === t.v ? [k] : []));
    if (hits.length > 1) {
      const letters = hits.map(channelLetter);
      throw new Error(`"${t.v}" is ambiguous: columns ${letters.join(", ")} are all named "${t.v}" — use the letter, e.g. ${letters[0]}`);
    }
    if (hits.length === 1) out.push({ from: t.p, to: t.p + t.v.length, text: channelLetter(hits[0]) });
  });
  return out;
}

function indexOfName(labels: readonly string[], name: string): number {
  const exact = labels.flatMap((l, i) => (l === name ? [i] : []));
  const key = name.trim().toLowerCase();
  const hits = exact.length ? exact : labels.flatMap((l, i) => (l.trim().toLowerCase() === key ? [i] : []));
  if (hits.length > 1) {
    const letters = hits.map(channelLetter);
    throw new Error(`col("${name}") is ambiguous: columns ${letters.join(", ")} are all named "${name}" — use the letter, e.g. col(${letters[0]})`);
  }
  return hits.length === 1 ? hits[0] : -1;
}

// ── text comparison ─────────────────────────────────────────────────────

type TextRef = { col: string } | { text: string };

/** At a comparison's start: `A == "x"`, `col("T") != "x"`, or the reverse.
 *  Consumes the whole comparison and returns it, or returns undefined having
 *  consumed nothing (an ordinary numeric comparison). */
export function tryParseTextCompare(ops: ParserOps): FormulaFn | undefined {
  const refLen = (at: number): number => {
    const t = ops.peekAt(at);
    if (t?.t === "name" && t.v === "col" && isOp(ops.peekAt(at + 1), "(") && ops.peekAt(at + 2)?.t === "str" && isOp(ops.peekAt(at + 3), ")")) return 4;
    if (t?.t === "name" && t.v !== "col" && !isOp(ops.peekAt(at + 1), "(") && !isOp(ops.peekAt(at + 1), "[")) return 1;
    return 0;
  };
  const isEq = (at: number) => isOp(ops.peekAt(at), "==") || isOp(ops.peekAt(at), "!=");
  let ref: TextRef;
  let value: string;
  let op: string;
  const left = refLen(0);
  if (left && isEq(left) && ops.peekAt(left + 1)?.t === "str") {
    ref = readRef(ops, left);
    op = ops.eat().v as string;
    value = (ops.eat() as Extract<Tok, { t: "str" }>).v;
  } else if (ops.peek()?.t === "str" && isEq(1) && refLen(2)) {
    value = (ops.eat() as Extract<Tok, { t: "str" }>).v;
    op = ops.eat().v as string;
    ref = readRef(ops, refLen(0));
  } else {
    return undefined;
  }
  // Reads the row's level table / text cells, which a single-row incremental
  // recompute (lib/formulaIncremental.ts) does not supply: report it as not
  // row-local so that path falls back to a full recompute.
  ops.nonLocal("aggregate");
  const want = value.trim();
  return (c, ex) => {
    const got = textAt(ref, c, ex);
    if (got === null) return NaN;
    return (got === want) === (op === "==") ? 1 : 0;
  };
}

function readRef(ops: ParserOps, len: number): TextRef {
  if (len === 1) {
    const name = (ops.eat() as Extract<Tok, { t: "name" }>).v;
    ops.ref(name);
    return { col: name };
  }
  ops.eat(); // col
  ops.eat(); // (
  const text = (ops.eat() as Extract<Tok, { t: "str" }>).v;
  ops.eat(); // )
  return { text };
}

function textAt(ref: TextRef, c: Record<string, number>, ex: FormulaRowContext | undefined): string | null {
  if (!ex) throw new Error("text comparison has no row context to evaluate against");
  if ("text" in ref) {
    const cells = ex.text?.[ref.text];
    if (!cells) throw new Error(`no column named "${ref.text}"`);
    return String(cells[ex.row] ?? "").trim();
  }
  const levels = ex.levels?.[ref.col];
  if (!levels) {
    if (c[ref.col] === undefined) throw new Error(`unknown variable "${ref.col}"`);
    throw new Error(`${ref.col} is a numeric column; compare it with a number, not text`);
  }
  const code = c[ref.col];
  return Number.isInteger(code) && code >= 0 && code < levels.length ? levels[code].trim() : null;
}

// ── A[i] and aggregate ranges ───────────────────────────────────────────

const atRow = (arr: readonly number[] | undefined, oneBased: number, col: string): number => {
  if (!arr) throw new Error(`unknown variable "${col}"`);
  return Number.isInteger(oneBased) && oneBased >= 1 && oneBased <= arr.length ? arr[oneBased - 1] : NaN;
};

/** After a bare column name, with `[` next: `A[i]` (a scalar). A range
 *  `A[i:j]` outside an aggregate is refused with what to write instead. */
export function parseIndexSuffix(col: string, ops: ParserOps): FormulaFn {
  ops.nonLocal("lag"); // reads a row other than the one being evaluated
  ops.expectOp("[");
  const index = ops.parseExpr();
  if (isOp(ops.peek(), ":")) throw new Error(`${col}[i:j] is a range of rows; use it inside an aggregate, e.g. sum(${col}[i:j])`);
  ops.expectOp("]");
  return (c, ex) => {
    if (!ex) throw new Error(`${col}[…] has no row context to evaluate against`);
    return atRow(ex.columns[col], index(c, ex), col);
  };
}

/** Inside `agg(`: a bare column with a `[i:j]` range, then `)`. Returns
 *  undefined (nothing consumed) when the argument is not that shape. */
function tryParseAggregateRange(fname: string, ops: ParserOps, consts: Record<string, number>): FormulaFn | undefined {
  const first = ops.peek();
  if (!AGGREGATE_NAMES.has(fname) || first?.t !== "name" || first.v in consts || !isOp(ops.peekAt(1), "[")) return undefined;
  ops.nonLocal("aggregate");
  const col = (ops.eat() as Extract<Tok, { t: "name" }>).v;
  ops.ref(col);
  ops.expectOp("[");
  const from = ops.parseExpr();
  ops.expectOp(":");
  const to = ops.parseExpr();
  ops.expectOp("]");
  ops.expectOp(")");
  const name = fname as AggregateName;
  // One reduction per (column array, range): every row of a recompute passes
  // the same array, and a constant range is the overwhelmingly common case.
  const memo = new WeakMap<readonly number[], Map<string, number>>();
  return (c, ex) => {
    if (!ex) throw new Error(`${fname}() has no row context to evaluate against`);
    const arr = ex.columns[col];
    if (!arr) throw new Error(`unknown variable "${col}"`);
    const [i, j] = [from(c, ex), to(c, ex)];
    if (!Number.isInteger(i) || !Number.isInteger(j)) return NaN;
    // Never clamped: sum(A[0:2]) silently summing rows 1..2 hides an
    // off-by-one from 0-based habits.
    if (j < i) throw new Error(`${col}[${i}:${j}] is empty: the range must run from a lower row to a higher one`);
    if (i < 1 || j > arr.length) throw new Error(`${col}[${i}:${j}] is outside rows 1..${arr.length} — rows are numbered from 1, and a range is inclusive at both ends`);
    const key = `${i}:${j}`;
    let cache = memo.get(arr);
    if (!cache) memo.set(arr, (cache = new Map()));
    let v = cache.get(key);
    if (v === undefined) cache.set(key, (v = computeAggregate(name, arr.slice(i - 1, j))));
    return v;
  };
}

// ── cumsum(A), sheet("Name", A), and a col("…") left unresolved ────────

/** `cumsum(`, `sheet(` or `col(` after the name and `(` were eaten. */
function tryParseRefCall(fname: string, ops: ParserOps): FormulaFn | undefined {
  if (fname === "cumsum") {
    ops.nonLocal("aggregate");
    const t = ops.eat();
    if (t?.t !== "name" || !isOp(ops.peek(), ")")) throw new Error("cumsum() expects a bare column name, e.g. cumsum(A)");
    ops.ref(t.v);
    ops.expectOp(")");
    const col = t.v;
    const memo = new WeakMap<readonly number[], number[]>();
    return (_c, ex) => {
      if (!ex) throw new Error("cumsum() has no row context to evaluate against");
      const arr = ex.columns[col];
      if (!arr) throw new Error(`unknown variable "${col}"`);
      let sums = memo.get(arr);
      if (!sums) {
        let total = 0;
        sums = arr.map((v) => (Number.isFinite(v) ? (total += v) : NaN));
        memo.set(arr, sums);
      }
      return sums[ex.row] ?? NaN;
    };
  }
  if (fname === "sheet") {
    const name = ops.eat();
    if (name?.t !== "str") throw new Error('sheet() expects a worksheet name in quotes, e.g. sheet("Run 2", A)');
    ops.expectOp(",");
    const col = ops.eat();
    if (col?.t !== "name") throw new Error('sheet() expects a column letter after the name, e.g. sheet("Run 2", A)');
    ops.expectOp(")");
    ops.nonLocal("aggregate"); // reads another worksheet: never incremental
    // NOT ops.ref(): the letter names a column of ANOTHER worksheet, so the
    // column-shift rewrite and this sheet's dependency list must not see it.
    return (_c, ex) => {
      if (!ex?.sheet) throw new Error("sheet() has no worksheet context to evaluate against");
      if (col.v === REMOVED_COLUMN) throw new Error(`the column this formula read in worksheet "${name.v}" was removed`);
      const arr = ex.sheet(name.v)[col.v];
      if (!arr) throw new Error(`worksheet "${name.v}" has no column ${col.v}`);
      return ex.row < arr.length ? arr[ex.row] : NaN;
    };
  }
  if (fname === "col") {
    const t = ops.peek();
    if (t?.t === "name" && isOp(ops.peekAt(1), ")")) {
      ops.eat();
      ops.ref(t.v);
      ops.expectOp(")");
      return (c) => {
        const v = c[t.v];
        if (v === undefined) throw new Error(`unknown variable "${t.v}"`);
        return v;
      };
    }
    throw new Error(t?.t === "str" ? `no column named "${t.v}"` : 'col() expects a column letter or a name in quotes, e.g. col(A) or col("Moment")');
  }
  return undefined;
}

// ── the evaluation context ──────────────────────────────────────────────

let sheetDatasets: (() => readonly Dataset[]) | null = null;
let sheetOverride: readonly Dataset[] | null = null;
setCellSheetSource(() => sheetOverride ?? sheetDatasets?.() ?? []); // cell formulas read other worksheets by name (lib/cellFormulaRun.ts)

/** Where `sheet(…)` finds worksheets (by the id a column is linked to): the
 *  store registers its live dataset list when this module loads
 *  (store/computedColumns.ts). */
export function setFormulaSheetSource(datasets: (() => readonly Dataset[]) | null): void {
  sheetDatasets = datasets;
}

/** Evaluate `fn` with `sheet()` reading `datasets` instead of the live store. */
export function withSheetDatasets<T>(datasets: readonly Dataset[], fn: () => T): T {
  const before = sheetOverride;
  sheetOverride = datasets;
  try {
    return fn();
  } finally {
    sheetOverride = before;
  }
}

/** The worksheet a `sheet("name", …)` call is linked to — or the reason it
 *  cannot be read. NEVER looked up by name: an unlinked, cut or unloaded
 *  reference is an error, not a guess. */
function linkedSheet(name: string, sheets: readonly SheetBinding[] | undefined): DataStruct {
  const link = sheets?.find((b) => b.name === name);
  if (!link) throw new Error(`sheet("${name}", …) is not linked to a worksheet — edit the formula to link it`);
  const ds = link.id === null ? undefined : (sheetOverride ?? sheetDatasets?.() ?? []).find((d) => d.id === link.id);
  if (!ds) throw new Error(`worksheet "${name}" was removed, so sheet("${name}", …) has nothing to read — edit or remove this column`);
  if (ds.pending) throw new Error(`worksheet "${ds.name}" has not loaded its full data yet — open it, then recalculate`);
  return ds.data;
}

/** The level table of the categorical column the mirror `f` reads, or null. */
function mirrorLevels(f: ComputedColumn): readonly string[] | null {
  const link = mirrorLink(f);
  const col = link && link.letter !== "x" ? channelIndexOf(link.letter) : null;
  if (!link || col === null) return null;
  try {
    return categoricalLevels(linkedSheet(link.sourceName, f.sheets), col);
  } catch {
    return null; // a deleted or still-loading source: the column's own error says so
  }
}

/** The text/level/other-sheet parts of a formula's row context. */
export function rowContextExtras(
  metadata: DataStruct["metadata"],
  labels: readonly string[],
  catLevels: Record<number, readonly string[]>,
  f: ComputedColumn,
): Pick<FormulaRowContext, "levels" | "text" | "sheet" | "range"> {
  const sheets = f.sheets;
  const levels: Record<string, readonly string[]> = {};
  for (const [i, table] of Object.entries(catLevels)) if (Number(i) < labels.length) levels[channelLetter(Number(i))] = table;
  const text: Record<string, readonly string[]> = {};
  // Converted on first read only: most formulas never compare text.
  for (const [name, cells] of textColumnEntries({ metadata })) {
    let rows: readonly string[] | undefined;
    Object.defineProperty(text, name, { enumerable: true, get: () => (rows ??= cells.map((c) => String(c ?? ""))) });
  }
  const cache = new Map<string, Record<string, readonly number[]>>();
  const sheet = (name: string) => {
    let cols = cache.get(name);
    if (!cols) {
      const ds = linkedSheet(name, sheets);
      const built: Record<string, readonly number[]> = { x: ds.time };
      ds.labels.forEach((_, c) => (built[channelLetter(c)] = ds.values.map((row) => row[c])));
      cache.set(name, (cols = built));
    }
    return cols;
  };
  return { levels, text, sheet, ...(f.ranges?.length ? { range: rangeReader(f, sheetOverride ?? sheetDatasets?.() ?? []) } : {}) };
}

// ── row statistics across columns (audit #19) ───────────────────────────

const finiteOf = (a: number[]): number[] => a.filter((v) => Number.isFinite(v));
const sumOf = (a: number[]): number => a.reduce((s, v) => s + v, 0);

export const ROW_FUNCS: Record<string, (...a: number[]) => number> = {
  rowmean: (...a) => ((f) => (f.length ? sumOf(f) / f.length : NaN))(finiteOf(a)),
  rowsd: (...a) => {
    const f = finiteOf(a);
    if (f.length < 2) return NaN;
    const m = sumOf(f) / f.length;
    return Math.sqrt(sumOf(f.map((v) => (v - m) ** 2)) / (f.length - 1));
  },
  rowmin: (...a) => ((f) => (f.length ? minOf(f) : NaN))(finiteOf(a)),
  rowmax: (...a) => ((f) => (f.length ? maxOf(f) : NaN))(finiteOf(a)),
  rowsum: (...a) => ((f) => (f.length ? sumOf(f) : NaN))(finiteOf(a)),
  rown: (...a) => finiteOf(a).length,
};

/** Every dataset with a formula error — one compiled before this module
 *  loaded reports EXTENSION_PENDING, or a plain syntax error for a text
 *  comparison (lib/formulaExt.ts) — recomputed; the others unchanged (same
 *  object). The store calls it once, when this module has loaded. */
export function recomputeExtensionPending(datasets: Dataset[]): Dataset[] {
  // The SAME array when nothing was waiting: the store's `datasets` identity
  // must not change just because this module finished loading.
  const waiting = (d: Dataset): boolean => (!!(d.formulas || d.colFormulas) && Object.keys(d.formulaErrors ?? {}).length > 0) || !!(d.colFormulas && d.data.metadata?.["__quantized_cell_formulas"]); // cell formulas stored while this module was missing: their numbers are not known to be current
  if (!datasets.some(waiting)) return datasets;
  return datasets.map((d) => (waiting(d) ? recalcAfterLoad(d, cellExtension.calcColumns) : d)); // kept formulas and cell formulas too (lib/columnFormulaRun.ts)
}

/** The named ranges `ranges` changed: every worksheet with a formula linked to one of `ids` (all of them when undefined)
 *  is re-evaluated against `datasets` and `ranges` — a recompute inside a store update, before it is committed. The same
 *  array when no worksheet holds such a formula. */
const refreshRangeReaders = (datasets: Dataset[], ranges: readonly NamedRange[], ids?: ReadonlySet<string>): Dataset[] =>
  refreshReaders(datasets, ranges, ids, withSheetDatasets);

/** What the store does when this module arrives (store/computedColumns.ts's
 *  load hook): `sheet()` reads its live dataset list, and the formulas that
 *  were waiting for this module are recomputed. */
export function attachStore(getDatasets: () => Dataset[], setDatasets: (datasets: Dataset[]) => void, getRanges: () => readonly NamedRange[]): void {
  setFormulaSheetSource(getDatasets);
  installRangeSource(getRanges);
  const datasets = recomputeExtensionPending(getDatasets());
  if (datasets !== getDatasets()) setDatasets(datasets);
}

registerFormulaExtension({
  complex: COMPLEX_OPS,
  parseConditional: (cond, ops) => {
    ops.expectOp("?");
    const a = ops.parseExpr(); // right-associative: a branch may itself be `c ? x : y`
    ops.expectOp(":");
    const b = ops.parseExpr();
    return (c, ex) => ((cv) => (Number.isNaN(cv) ? NaN : cv !== 0 ? a(c, ex) : b(c, ex)))(cond(c, ex));
  },
  tryParseTextCompare,
  parseIndexSuffix,
  tryParseCall: (fname, ops, consts) => tryParseRangeCall(fname, ops) ?? tryParseRefCall(fname, ops) ?? tryParseSpecialCall(fname, ops) ?? tryParseTextCall(fname, ops) ?? tryParseDateCall(fname, ops) ?? tryParseGroupAggCall(fname, ops, consts) ?? tryParseStatCall(fname, ops, consts) ?? tryParseSignalCall(fname, ops, consts) ?? tryParseWave2Call(fname, ops) ?? tryParseAggregateRange(fname, ops, consts),
  resolveColumnNames,
  rowContextExtras,
  argumentRefusal,
  funcs: { ...REAL_COMPLEX_FUNCS, ...ROW_FUNCS, ...MATH_FUNCS, ...DATE_FUNCS, ...DIST_FUNCS, ...WAVE2_FUNCS },
  linkSheets,
  shiftSheetRefs,
  sheetColumnsRead,
  withSheetDatasets,
  refreshRangeReaders,
  mirrorLevels,
  ...cellExtension,
});
