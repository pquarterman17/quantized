// Cell formulas (worksheet audit W19): the text side. A formula typed as `=...` in a data cell is stored as its text in
// the sparse sidecar `{ [col]: { [row]: "=..." } }` under `CELL_FORMULAS_KEY` (lib/rowSidecars.ts: sliced with the rows,
// remapped with the columns, exactly as the cell notes are) and its RESULT is an ordinary number in `data.values`.
//
// A reference is `A3`, `$A$3`, `A1:A10`, `Sheet2!A3` or `'My sheet'!A3`; rows are the numbers the row header shows
// (1-based), columns the letters the header shows, and a lowercase single `x` names the X column (`x3`): an uppercase `X`
// is the 24th data column, as everywhere in the formula language. Everything else (functions, operators) is the existing
// formula parser's: the evaluator rewrites a reference to the parser's own `A[3]` / `sum(A[1:10])` form and never evals.
// SHORT NAMES (lib/columnShortNames.ts) and references: a cell reference ALWAYS names the column by its LETTER, whatever the
// header shows; a short name is never read inside a cell formula (a bare `Temp` is `#NAME`). A short name cannot look like a
// reference (one to three letters then digits is refused when it is set), and the scanner takes `T1` as column T, row 1 first,
// so giving a column a short name never changes what a stored reference means.
// This module is pure text work and lazy (lib/cellFormulaRun.ts evaluates; store/cellFormulaRun.ts writes).

/** A worksheet's cell formulas, `{ [col]: { [row]: "=..." } }`: sparse, in the metadata sidecar `CELL_FORMULAS_KEY` (lib/rowSidecars.ts). */
export type CellFormulas = Record<string, Record<string, string>>;

/** A reference found in a formula body. `col` -1 is X. */
export interface CellRef {
  start: number;
  end: number;
  sheet?: string;
  col: number;
  row: number; // 0-based
  colAbs: boolean;
  rowAbs: boolean;
  to?: { col: number; row: number; colAbs: boolean; rowAbs: boolean };
}

export const REF_ERROR = "#REF!";
const CELL = String.raw`(\$?)([A-Za-z]{1,3})(\$?)(\d+)`;
const SHEET = String.raw`(?:'([^']+)'|([A-Za-z_][A-Za-z0-9_.]*))!`;
const SCAN = new RegExp(String.raw`"[^"]*"|'[^']*'(?!!)|(?<![A-Za-z0-9_.$])(?:${SHEET})?${CELL}(?::${CELL})?(?![A-Za-z0-9_]|\s*\()`, "g"); // a name before "(" is a function: log10 (A1)

/** Column number of a letter run: `x` is X (-1), others the bijective base 26 of the uppercase letters. */
export function letterToCol(letters: string): number {
  if (letters === "x") return -1;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export function colToLetters(col: number): string {
  if (col < 0) return "x";
  let n = col;
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** Every reference of `body` (the text after the `=`), in order. String literals are skipped. */
export function scanRefs(body: string): CellRef[] {
  const out: CellRef[] = [];
  for (const m of body.matchAll(SCAN)) {
    if (m[0][0] === '"' || (m[0][0] === "'" && m[4] === undefined)) continue;
    const ref: CellRef = { start: m.index!, end: m.index! + m[0].length, sheet: m[1] ?? m[2], col: letterToCol(m[4]), row: Number(m[6]) - 1, colAbs: m[3] === "$", rowAbs: m[5] === "$" };
    if (m[8] !== undefined) ref.to = { col: letterToCol(m[8]), row: Number(m[10]) - 1, colAbs: m[7] === "$", rowAbs: m[9] === "$" };
    out.push(ref);
  }
  return out;
}

export const sheetPrefix = (s: string | undefined): string => (s === undefined ? "" : /^[A-Za-z_][A-Za-z0-9_.]*$/.test(s) ? `${s}!` : `'${s}'!`);
const cellText = (c: number, r: number, ca: boolean, ra: boolean): string => `${ca ? "$" : ""}${colToLetters(c)}${ra ? "$" : ""}${r + 1}`;

/** `ref` as the user would type it. */
export const refText = (r: CellRef): string => `${sheetPrefix(r.sheet)}${cellText(r.col, r.row, r.colAbs, r.rowAbs)}${r.to ? ":" + cellText(r.to.col, r.to.row, r.to.colAbs, r.to.rowAbs) : ""}`;

/** `text` with every reference replaced by `fn(ref)`: a CellRef (rewritten), or null for `#REF!`. */
export function mapRefs(text: string, fn: (r: CellRef) => CellRef | null): string {
  const body = text.startsWith("=") ? text.slice(1) : text;
  let out = "";
  let at = 0;
  for (const r of scanRefs(body)) {
    const next = fn(r);
    out += body.slice(at, r.start) + (next ? refText(next) : REF_ERROR);
    at = r.end;
  }
  return "=" + out + body.slice(at);
}

const shiftPart = (c: number, r: number, ca: boolean, ra: boolean, dc: number, dr: number): { col: number; row: number } | null => {
  const col = ca ? c : c + dc;
  const row = ra ? r : r + dr;
  return col < -1 || row < 0 ? null : { col, row };
};

/** The formula as copied `dr` rows and `dc` columns away: relative parts move, `$` parts stay (an off-sheet result is `#REF!`). */
export function shiftFormula(text: string, dr: number, dc: number): string {
  return mapRefs(text, (r) => {
    const a = shiftPart(r.col, r.row, r.colAbs, r.rowAbs, dc, dr);
    const b = r.to && shiftPart(r.to.col, r.to.row, r.to.colAbs, r.to.rowAbs, dc, dr);
    return !a || (r.to && !b) ? null : { ...r, col: a.col, row: a.row, to: b ? { ...r.to!, col: b.col, row: b.row } : undefined };
  });
}

/** The same-sheet formula rewritten for a row operation. `next[old]` is the new row of old row `old`, -1 when it is gone (or
 *  appears more than once). A range keeps its meaning when its endpoints survive in order (rows inserted inside stretch
 *  it, rows deleted inside shrink it) or, for a reordering, when it is permuted within itself; any other range, and
 *  every reference to a gone row, becomes `#REF!`. `moved`: the operation reorders rows (a sort), where only the rule
 *  "same set of rows" keeps a range. */
export function rewriteRows(text: string, next: readonly number[], moved: boolean): string {
  const to = (r: number): number => (r >= 0 && r < next.length ? next[r] : r); // rows past the span did not move
  return mapRefs(text, (ref) => {
    if (ref.sheet !== undefined) return ref;
    const n1 = to(ref.row);
    if (n1 < 0) return null;
    if (!ref.to) return { ...ref, row: n1 };
    const [lo, hi] = [Math.min(ref.row, ref.to.row), Math.max(ref.row, ref.to.row)];
    if (moved) {
      const rows = new Set<number>();
      for (let r = lo; r <= hi; r++) rows.add(to(r));
      return rows.size === hi - lo + 1 && [...rows].every((r) => r >= lo && r <= hi) ? ref : null;
    }
    let a = lo;
    while (a <= hi && to(a) < 0) a++;
    let b = hi;
    while (b >= a && to(b) < 0) b--;
    return a > b ? null : { ...ref, row: to(ref.row <= ref.to.row ? a : b), to: { ...ref.to, row: to(ref.row <= ref.to.row ? b : a) } };
  });
}

/** The rewritten formula after a column change: `map(col)` is the new column of an old one (null: gone). Sheet-qualified references are left alone. */
export function rewriteCols(text: string, map: (col: number) => number | null): string {
  return mapRefs(text, (ref) => {
    if (ref.sheet !== undefined) return ref;
    const a = ref.col < 0 ? -1 : map(ref.col);
    const b = ref.to ? (ref.to.col < 0 ? -1 : map(ref.to.col)) : undefined;
    return a === null || b === null ? null : { ...ref, col: a, to: ref.to && b !== undefined ? { ...ref.to, col: b } : undefined };
  });
}

/** Worksheet names a formula reads. */
export const sheetsRead = (text: string): string[] => [...new Set(scanRefs(text.slice(1)).flatMap((r) => (r.sheet === undefined ? [] : [r.sheet])))];

/** The sidecar as stored, read defensively: only an in-range, well-formed entry counts. */
export function sanitizeCellFormulas(raw: unknown, width: number, height: number): CellFormulas | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: CellFormulas = {};
  for (const [c, rows] of Object.entries(raw)) {
    const col = Number(c);
    if (!Number.isInteger(col) || col < 0 || col >= width || !rows || typeof rows !== "object" || Array.isArray(rows)) continue;
    for (const [r, text] of Object.entries(rows)) {
      const row = Number(r);
      if (Number.isInteger(row) && row >= 0 && row < height && typeof text === "string" && text.startsWith("=") && text.length > 1 && text.length <= 4000) (out[c] ??= {})[r] = text;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** The formula at a cell, or undefined. */
export const formulaAt = (cf: CellFormulas | undefined, row: number, col: number): string | undefined => cf?.[String(col)]?.[String(row)];

/** `cf` with `changes` applied (`null` removes); the same object when nothing changed. An emptied sidecar is `undefined`. */
export function withCellFormulas(cf: CellFormulas | undefined, changes: readonly { row: number; col: number; text: string | null }[]): CellFormulas | undefined {
  const out: CellFormulas = {};
  for (const [c, rows] of Object.entries(cf ?? {})) out[c] = { ...rows };
  let changed = false;
  for (const { row, col, text } of changes) {
    const had = out[String(col)]?.[String(row)];
    if ((had ?? null) === text) continue;
    changed = true;
    if (text === null) {
      delete out[String(col)][String(row)];
      if (!Object.keys(out[String(col)]).length) delete out[String(col)];
    } else (out[String(col)] ??= {})[String(row)] = text;
  }
  if (!changed) return cf;
  return Object.keys(out).length ? out : undefined;
}


/** How many formulas the sidecar holds. */
export const countCellFormulas = (cf: CellFormulas | undefined): number => Object.values(cf ?? {}).reduce((n, rows) => n + Object.keys(rows).length, 0);

/** The error kind (`#REF`, `#DIV/0`, `#CYCLE`, `#NAME`) of a message thrown while compiling or evaluating a formula. */
export function errorKind(message: string): string {
  if (/#REF|outside rows|no column|has no column/.test(message)) return "#REF";
  if (/circular|#CYCLE/.test(message)) return "#CYCLE";
  if (/\/ 0|division by zero|#DIV/.test(message)) return "#DIV/0";
  return "#NAME";
}
