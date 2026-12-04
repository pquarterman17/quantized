// Worksheet Find / Replace (N4) -- pure. The worksheet grid's numeric cells,
// searched either as TEXT (the cell's full-precision number text contains the
// query) or as a WHOLE CELL (the number equals the query's number; an empty
// whole-cell query finds the missing cells). The result is a list of cell
// addresses in display order; replacing turns it into `CellEdit`s the store's
// `setCellBlock` applies as ONE undo step.
//
// Categorical columns are skipped (their cells hold level codes, not what the
// grid shows); Origin text columns are not in `data` at all.

import { parseCell, type CellEdit } from "./clipboardGrid";
import { isCategoricalChannel } from "./categorical";
import { AUTO, DEFAULT_PATTERN, type ColumnTime, formatTimeCell } from "./columnTime";
import { parseTimeCell } from "./columnTimeParse";
import type { DataStruct } from "./types";

export interface FindOptions {
  query: string;
  matchCase: boolean;
  /** The whole cell must equal the query (numerically) instead of containing it. */
  wholeCell: boolean;
  /** Allow a partial-text replace, which rewrites DIGITS inside numbers. Off by
   *  default: find still matches partial text, but replacing it is refused. */
  insideNumbers?: boolean;
  /** A date, time, month or weekday column's kind (lib/columnKind.ts): its cells are searched as what the grid shows
   *  ("2026-03" finds March), and a whole-cell query or replacement is read as a date, not as a number. */
  timeAt?: (col: number) => ColumnTime | null;
}

/** A cell address: original row, column (-1 = the x / time column). */
export interface FindCell {
  row: number;
  col: number;
}

export interface FindScope {
  rows?: ReadonlySet<number> | null;
  cols?: ReadonlySet<number> | null;
  /** Columns the grid hides: never searched, so Find cannot land on (and
   *  Replace all cannot rewrite) a cell the user cannot see. */
  skip?: ReadonlySet<number> | null;
}

/** The text a cell is searched as: its number, or, in a date / time / month / weekday column, what the grid shows. */
function cellText(v: number | undefined, ct?: ColumnTime | null): string {
  if (v === undefined || Number.isNaN(v)) return "";
  if (!ct) return String(v);
  return formatTimeCell(v, ct.pattern === AUTO ? { kind: ct.kind, pattern: DEFAULT_PATTERN[ct.kind] } : ct);
}

/** The number a whole-cell `text` means in column `ct` (NaN = blank), or null when it cannot be read. */
function wholeTarget(text: string, ct: ColumnTime | null | undefined): number | null {
  if (!ct) return parseCell(text);
  const r = parseTimeCell(text, ct.pattern === AUTO ? { kind: ct.kind, pattern: ct.kind === "date" ? "YYYY-MM-DD" : DEFAULT_PATTERN[ct.kind] } : ct);
  return "value" in r ? r.value : null;
}

/** Every cell matching `opts`, walking `order` (the visible rows, display
 *  order) and, within a row, the x column then the value columns. */
export function findCells(data: DataStruct, opts: FindOptions, order: readonly number[], scope: FindScope = {}): FindCell[] {
  const { query, matchCase, wholeCell } = opts;
  if (query === "" && !wholeCell) return [];
  const needle = matchCase ? query : query.toLowerCase();
  const targets = new Map<number, number | null>(); // a whole-cell query, read once per column kind
  const matches = (v: number | undefined, col: number): boolean => {
    const ct = opts.timeAt?.(col) ?? null;
    if (wholeCell) {
      const key = ct ? col : -2;
      if (!targets.has(key)) targets.set(key, wholeTarget(query, ct));
      const target = targets.get(key);
      if (target === null || target === undefined) return false;
      return Number.isNaN(target) ? v === undefined || Number.isNaN(v) : v === target;
    }
    const text = cellText(v, ct);
    return (matchCase ? text : text.toLowerCase()).includes(needle);
  };
  const out: FindCell[] = [];
  for (const row of order) {
    if (scope.rows && !scope.rows.has(row)) continue;
    if ((!scope.cols || scope.cols.has(-1)) && matches(data.time[row], -1)) out.push({ row, col: -1 });
    const width = data.values[row]?.length ?? data.labels.length;
    for (let col = 0; col < width; col++) {
      if (scope.cols && !scope.cols.has(col)) continue;
      if (scope.skip?.has(col)) continue;
      if (isCategoricalChannel(data, col)) continue;
      if (matches(data.values[row]?.[col], col)) out.push({ row, col });
    }
  }
  return out;
}

export interface ReplaceResult {
  edits: CellEdit[];
  /** Matches whose replaced text is not a number: left unchanged. */
  skipped: number;
  /** Matches in computed (formula) columns: read-only, left unchanged. */
  readOnly: number;
  /** Set when nothing was done at all, and why. */
  error: string | null;
  /** The first change as text, e.g. "-0.1752 → -9.752e16" (for a preview). */
  first: string | null;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Turn `hits` into edits. `writableCols` is the count of non-computed value
 *  columns; hits at or beyond it are counted, not edited. A whole-cell
 *  replacement must itself be a number (blank = missing) -- refused up front;
 *  a text replacement is applied inside the cell's number text and the result
 *  re-read, skipping any cell it would make unreadable. */
export function replaceCells(data: DataStruct, hits: readonly FindCell[], opts: FindOptions, replacement: string, writableCols: number): ReplaceResult {
  const empty = { edits: [], skipped: 0, readOnly: 0, first: null };
  if (!opts.wholeCell && !opts.insideNumbers) {
    return { ...empty, error: "Replacing part of a number would edit its digits. Tick Whole cell to replace values, or Replace inside numbers (edits digits)." };
  }
  const wholes = new Map<number, number | null>();
  const wholeFor = (col: number): number | null => {
    const ct = opts.timeAt?.(col) ?? null;
    const key = ct ? col : -2;
    if (!wholes.has(key)) wholes.set(key, wholeTarget(replacement, ct));
    return wholes.get(key) ?? null;
  };
  if (opts.wholeCell) {
    const bad = [...new Set(hits.filter((h) => h.col < writableCols).map((h) => h.col))].find((c) => wholeFor(c) === null);
    if (bad !== undefined) {
      const ct = opts.timeAt?.(bad);
      const why = ct ? parseTimeCell(replacement, ct) : null;
      return { ...empty, error: ct && why && "error" in why ? `"${replacement}" was refused: ${why.error} — nothing was replaced` : `"${replacement}" is not a number — nothing was replaced` };
    }
  }
  const re = opts.wholeCell ? null : new RegExp(escapeRe(opts.query), opts.matchCase ? "g" : "gi");
  const edits: CellEdit[] = [];
  let skipped = 0;
  let readOnly = 0;
  let first: string | null = null;
  const note = (from: number | undefined, to: number, col: number) => {
    const ct = opts.timeAt?.(col);
    first ??= `${cellText(from, ct) || "(blank)"} → ${Number.isNaN(to) ? "(blank)" : cellText(to, ct)}`;
  };
  for (const { row, col } of hits) {
    if (col >= writableCols) {
      readOnly++;
      continue;
    }
    if (opts.wholeCell) {
      const whole = wholeFor(col) as number;
      edits.push({ row, col, value: whole });
      note(col < 0 ? data.time[row] : data.values[row]?.[col], whole, col);
      continue;
    }
    const current = col < 0 ? data.time[row] : data.values[row]?.[col];
    const ct = opts.timeAt?.(col) ?? null;
    const text = cellText(current, ct).replace(re as RegExp, () => replacement);
    const value = ct ? wholeTarget(text, ct) : parseCell(text);
    if (value === null) skipped++;
    else {
      edits.push({ row, col, value });
      note(current, value, col);
    }
  }
  return { edits, skipped, readOnly, error: null, first };
}
