// The EAGER half of the Origin-like formula additions (worksheet audit #17).
// The parsing and evaluation live in lib/formulaRefs.ts, a LAZY chunk (the
// eager bundle has no room for them — scripts/check-bundle-size.mjs), which
// registers itself here when it loads. The store starts that load at creation
// (store/computedColumns.ts), so in practice it is there before anyone types
// a formula; until then a formula using the new syntax reports
// EXTENSION_PENDING and is recalculated the moment the module arrives. If the
// chunk FAILS to load, the store says so (status + a toast with Retry), and
// the next formula evaluation retries it on its own.
//
// Telling every new shape apart before the module arrives would cost eager
// bytes, so only `A[…]` and `c ? a : b` say EXTENSION_PENDING; cumsum/sheet/
// col/row* report "unknown function", and a text comparison or a ranged
// aggregate an ordinary syntax error. Either way it is an error, never a
// value, and the store recomputes every formula that errored once the module
// loads (formulaRefs.recomputeExtensionPending).

import type { ColumnShift } from "./channelRemap";
import type { CellFormulas } from "./cellFormulaRefs";
import type { NamedRange } from "./namedRanges";
import type { ComputedColumn, DataStruct, Dataset } from "./types";
import type { FormulaFn, FormulaRowContext, SheetBinding } from "./formulaTypes";
import type { ParserOps } from "./formulaRowFns";

/** Complex numbers inside an expression (lib/formulaComplex.ts, contract C9).
 *  The eager parser builds every operator and call of a formula that uses the
 *  syntax through `op`; `name` is the operator ("+", "^", "and", "neg", "?",
 *  "=" for the formula's final result) or the function called, `fn` the real
 *  function of that name when there is one. `own` are the names it parses itself. */
export interface ComplexOps {
  own: ReadonlySet<string>;
  op(name: string, args: FormulaFn[], fn?: (...a: number[]) => number): FormulaFn;
  /** The parser ops a special form called `name` parses its arguments with: each one refuses a complex value. */
  ops(base: ParserOps, name: string): ParserOps;
}

/** The sheet's `columnProps`, of which name resolution reads only the short names (lib/columnShortNames.ts). */
export type ColumnShorts = Readonly<Record<number, { short?: string } | undefined>>;

export interface FormulaExtension {
  complex: ComplexOps;
  /** After `cond`, with `?` next: `cond ? a : b`. */
  parseConditional(cond: FormulaFn, ops: ParserOps): FormulaFn;
  tryParseTextCompare(ops: ParserOps): FormulaFn | undefined;
  parseIndexSuffix(col: string, ops: ParserOps): FormulaFn;
  /** cumsum / sheet / col / an aggregate over a range — undefined when
   *  `fname(` is none of them. */
  tryParseCall(fname: string, ops: ParserOps, consts: Record<string, number>): FormulaFn | undefined;
  resolveColumnNames(expr: string, labels: readonly string[], props?: ColumnShorts): string;
  rowContextExtras(
    metadata: DataStruct["metadata"],
    labels: readonly string[],
    catLevels: Record<number, readonly string[]>,
    f: ComputedColumn,
  ): Pick<FormulaRowContext, "levels" | "text" | "sheet" | "range">;
  /** Cross-worksheet links (lib/sheetRefs.ts) and named-range links (lib/rangeRefs.ts). `target`: the letter of the column
   *  being written, against which a range on the formula's own worksheet is cycle-checked. */
  linkSheets(
    expr: string,
    datasets: readonly Dataset[],
    selfId: string,
    prior?: readonly SheetBinding[],
    priorRanges?: readonly SheetBinding[],
    target?: string,
  ): { sheets: SheetBinding[] | undefined; ranges?: SheetBinding[] } | { error: string };
  /** `oldName`: the name the worksheet had, which the cell formulas that read it by name (lib/cellFormulaRename.ts) still hold. */
  renameSheetRefs(datasets: readonly Dataset[], id: string, newName: string, oldName?: string): { datasets: Dataset[]; changed: string[] };
  renameRefusal(datasets: readonly Dataset[], id: string, newName: string): string | null;
  shiftSheetRefs(datasets: readonly Dataset[], id: string, shift: ColumnShift): { datasets: Dataset[]; changed: string[] };
  /** The level table of the categorical column a mirror column (lib/mirrorColumn.ts)
   *  reads, or null when `f` is no mirror or its source column has none. */
  mirrorLevels(f: ComputedColumn): readonly string[] | null;
  /** A dataset with its data columns' kept formulas and its cell formulas evaluated (lib/cellFormulaRun.ts); `manual` adds the "when asked" ones, `only` one column; `Dataset.dirtyCells` narrows the cells to their dependents. */
  calcColumns(d: Dataset, manual?: boolean, only?: number): Dataset;
  /** The names of the other worksheets whose cells `d` reads through cell formulas. */
  cellSheetsRead(d: Dataset): string[];
  /** The text side of cell formulas (lib/cellFormulaRefs.ts, lib/cellFormulaRun.ts), for the store actions and the column operations. */
  cells: {
    /** Why `text` cannot be a formula as typed (its syntax or a name), or null. */
    problem(text: string): string | null;
    /** The line refusing `text` as it is being typed, or pasted from elsewhere (lib/formulaExcel.ts); null. */
    typed(text: string): string | null;
    pasted(text: string): string | null;
    /** Why a formula at (row, col) closes a cycle with the others `cf` holds, or null. */
    cycleReason(d: Dataset, cf: CellFormulas, row: number, col: number): string | null;
    /** The worksheet names and column indices (-1 = X) a formula reads, as typed (`sheet` undefined: its own sheet). */
    refs(text: string): { sheet?: string; col: number; text: string }[];
    /** `cf` with `changes` applied (`text` null removes); the same object when nothing changed, undefined when none is left. */
    put(cf: CellFormulas | undefined, changes: readonly { row: number; col: number; text: string | null }[]): CellFormulas | undefined;
    /** How many formulas `cf` holds. */
    count(cf: CellFormulas | undefined): number;
    /** The formula copied `dr` rows and `dc` columns away: relative references move, `$` ones stay. */
    shift(text: string, dr: number, dc: number): string;
    /** `d`'s formulas after a column was removed, inserted or moved (their keys follow the columns, their references are re-lettered). */
    relabel(d: Dataset, shift: ColumnShift): Dataset;
  };
  /** Why a row operation on `ds` (a reorder `order`, or an insert or delete when omitted) is refused: its own formulas would lose their meaning, or another worksheet reads it by cell address. Null when none. */
  cellOrderRefusal(ds: Dataset, datasets: readonly Dataset[], order?: readonly number[]): string | null;
  /** Columns of worksheet `id` other worksheets read via sheet(): index -> reader names. */
  sheetColumnsRead(datasets: readonly Dataset[], id: string): Map<number, string[]>;
  /** The named ranges `ranges` changed (their rows or columns moved, or they were re-pointed): every formula reading one
   *  of `ids` is re-evaluated against `datasets` and `ranges` (a recompute inside a store update, before it is committed).
   *  The same array when no worksheet holds such a formula. */
  refreshRangeReaders(datasets: Dataset[], ranges: readonly NamedRange[], ids?: ReadonlySet<string>): Dataset[];
  /** Evaluate `fn` with `sheet()` reading `datasets` instead of the live
   *  store — for a recompute inside a store update, before it is committed. */
  withSheetDatasets<T>(datasets: readonly Dataset[], fn: () => T): T;
  /** The error of a call of the plain function `fname` whose constant arguments are invalid for every row (lib/formulaArgChecks.ts). */
  argumentRefusal(fname: string, args: readonly FormulaFn[]): Error | undefined;
  /** Row statistics across columns: rowmean(A, B, …) etc. */
  funcs: Record<string, (...a: number[]) => number>;
}

let ext: FormulaExtension | null = null;

/** The loaded extension, or null. Asking while it is NOT loaded and no load
 *  is in flight starts one (quietly, at most every RETRY_MS): a formula
 *  evaluation is the natural moment to retry a chunk that failed to load. */
export function formulaExtension(): FormulaExtension | null {
  if (!ext && !loading && Date.now() - lastFailure >= RETRY_MS) void loadFormulaExtension(true).catch(() => undefined);
  return ext;
}

export function registerFormulaExtension(e: FormulaExtension): void {
  ext = e;
}

export const EXTENSION_PENDING = "this formula uses Origin-style syntax whose module has not loaded yet; it recalculates as soon as it does";

/** The extension, or the pending error a formula needing it reports. */
export function requireExtension(): FormulaExtension {
  if (!ext) throw new Error(EXTENSION_PENDING);
  return ext;
}

type FormulaModule = typeof import("./formulaRefs");

/** Minimum gap between automatic reload attempts after a failure. */
export const RETRY_MS = 3000;
let loading: Promise<FormulaModule> | null = null;
let lastFailure = -Infinity;
let hooks: { loaded: (m: FormulaModule) => void; failed: (quiet: boolean) => void } | null = null;

/** What the store does when the module arrives (register its dataset list,
 *  recompute the formulas that were waiting) and when a load fails (say so,
 *  with a Retry) — set once, at store creation (store/computedColumns.ts). */
export function onFormulaExtension(h: typeof hooks): void {
  hooks = h;
}

/** Load the lazy formula module (one load in flight at a time). A failure —
 *  a chunk that would not download — is reported through the `failed` hook
 *  and leaves the next call free to try again; `quiet` marks an automatic
 *  retry, which the hook does not announce a second time. */
export function loadFormulaExtension(quiet = false): Promise<FormulaModule> {
  return (loading ??= import("./formulaRefs").then(
    (m) => {
      hooks?.loaded(m);
      return m;
    },
    (e: unknown) => {
      loading = null;
      lastFailure = Date.now();
      hooks?.failed(quiet);
      throw e;
    },
  ));
}
