// The evaluator of cell formulas (lib/cellFormulaRefs.ts holds the text side); lazy, reached through the formula
// extension's `calcColumns`, which the eager `recompute` calls on every data change. Order of work:
//   1. The dependency graph at cell level: a node per formula cell and per data column that keeps a formula
//      (lib/columnFormulas.ts). A cell reads cells and ranges of its own sheet (an edge from each formula cell inside,
//      and from the column's own formula); a column formula reads its letters (an edge from every formula cell in that
//      column; the existing parser cannot tell a row-local formula from a running one, so it is column against column).
//   2. A depth-first walk gives ONE deterministic order (columns left to right, rows top down, the walk entering a node's
//      dependencies in that same order) and finds every cycle: each node on one is `#CYCLE`.
//   3. Nodes run in that order. A column formula runs through the column-formula engine (`calcColumnFormulas`, one column at a
//      time); a cell formula is rewritten to the parser's own `A[3]` / `sum(A[1:10])` form and compiled by the same parser
//      (never eval), its references read through array-like views of the live values, so a result written a moment ago
//      is seen by the next formula.
// Other worksheets are read by name, at the values they hold now; the store recomputes a reader when a sheet it reads
// changes (store/recalcDatasets.ts). An error result is a blank (NaN, "missing") with the reason in `cellFormulaErrors`.
// `edits` (cells just written) narrows the pass to the formulas that depend on them, transitively.

import { calcColumnFormulas } from "./columnFormulaRun";
import { dropCells } from "./cellFormulaRows";
import { type CellFormulas, type CellRef, errorKind, REF_ERROR, sanitizeCellFormulas, scanRefs, sheetsRead } from "./cellFormulaRefs";
import { addressOf, ErrorIndex, passedOn } from "./cellFormulaErrors";
import { propagateIntoColumn } from "./columnErrorSpread";
import { channelLetter, compileFormula, referencedColumns } from "./formula";
import type { FormulaFn } from "./formulaTypes";
import { CELL_FORMULAS_KEY } from "./rowSidecars";
import type { Dataset } from "./types";

type SheetList = () => readonly Dataset[];
let sheetList: SheetList = () => [];
/** Where other worksheets are read from (lib/formulaRefs.ts registers the store's live list). */
export const setCellSheetSource = (f: SheetList): void => void (sheetList = f);

interface Parsed {
  fn?: FormulaFn;
  error?: string;
  refs: CellRef[];
  names: { sheet?: string; col: number }[]; // `__q<i>` of the rewritten text
}

const cache = new Map<string, Parsed>();

function parse(text: string): Parsed {
  let p = cache.get(text);
  if (p) return p;
  const body = text.slice(1);
  const refs = scanRefs(body);
  const names: Parsed["names"] = [];
  p = { refs, names };
  if (body.includes(REF_ERROR)) p.error = `#REF: a cell this formula read was deleted`;
  else {
    let out = "";
    let at = 0;
    const nameOf = (sheet: string | undefined, col: number): string => {
      let i = names.findIndex((n) => n.sheet === sheet && n.col === col);
      if (i < 0) i = names.push({ sheet, col }) - 1;
      return `__q${i}`;
    };
    for (const r of refs) {
      out += body.slice(at, r.start) + (r.to ? `${nameOf(r.sheet, r.col)}[${Math.min(r.row, r.to.row) + 1}:${Math.max(r.row, r.to.row) + 1}]` : `${nameOf(r.sheet, r.col)}[${r.row + 1}]`);
      at = r.end;
      if (r.to && r.to.col !== r.col) p.error = `#NAME: a range runs inside one column (${r.sheet ? r.sheet + "!" : ""}A1:A10), not across columns`;
    }
    out += body.slice(at);
    if (!p.error)
      try {
        p.fn = compileFormula(out);
      } catch (e) {
        p.error = `#NAME: ${e instanceof Error ? e.message : String(e)}`;
      }
  }
  if (cache.size > 50000) cache.clear();
  cache.set(text, p);
  return p;
}

/** The syntax and name problem of a formula as typed (null when it compiles). */
export const formulaProblem = (text: string): string | null => parse(text).error ?? null;

const view = (get: (r: number) => number, n: number): number[] =>
  new Proxy([] as number[], {
    get(_t, p) {
      if (p === "length") return n;
      if (p === "slice") return (a = 0, b = n) => Array.from({ length: Math.max(0, Math.min(b, n) - a) }, (_, i) => get(a + i));
      return typeof p === "string" && /^\d+$/.test(p) ? get(Number(p)) : undefined;
    },
  });

interface Node {
  key: string;
  col: number;
  row: number; // -1 for a column formula
}
const cellKey = (c: number, r: number): string => `${c}:${r}`;

/** The formula cells of `cf`, in the order columns left to right, rows top down. */
function formulaCells(cf: CellFormulas): Node[] {
  const out: Node[] = [];
  for (const c of Object.keys(cf).map(Number).sort((a, b) => a - b))
    for (const r of Object.keys(cf[String(c)]).map(Number).sort((a, b) => a - b)) out.push({ key: cellKey(c, r), col: c, row: r });
  return out;
}

export interface Plan {
  order: Node[];
  cyclic: Set<string>;
  deps: Map<string, Node[]>;
}

/** The order the formulas of `d` run in, and which nodes are on a cycle. `runCols`: the data columns whose formula runs. */
export function planCells(d: Dataset, cf: CellFormulas, runCols: ReadonlySet<number>): Plan {
  const nodes = formulaCells(cf);
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const colNodes = new Map<number, Node>([...runCols].sort((a, b) => a - b).map((c) => [c, { key: `col:${c}`, col: c, row: -1 }]));
  const rowsOf = new Map<number, number[]>(Object.keys(cf).map((c) => [Number(c), Object.keys(cf[c]).map(Number).sort((a, b) => a - b)]));
  const lower = (arr: number[], v: number): number => {
    let [lo, hi] = [0, arr.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const deps = new Map<string, Node[]>();
  const ownName = d.name;
  for (const n of nodes) {
    const list: Node[] = [];
    for (const ref of parse(cf[String(n.col)][String(n.row)]).refs) {
      if (ref.sheet !== undefined && ref.sheet !== ownName) continue;
      const [r1, r2] = ref.to ? [Math.min(ref.row, ref.to.row), Math.max(ref.row, ref.to.row)] : [ref.row, ref.row];
      const colNode = colNodes.get(ref.col);
      if (colNode) list.push(colNode);
      const rows = rowsOf.get(ref.col) ?? [];
      for (let i = lower(rows, r1); i < rows.length && rows[i] <= r2; i++) list.push(byKey.get(cellKey(ref.col, rows[i]))!);
    }
    deps.set(n.key, list);
  }
  for (const cn of colNodes.values()) {
    const list: Node[] = [];
    const cfx = d.colFormulas?.[cn.col];
    for (const letter of cfx ? referencedColumns(cfx.expr).letters : []) {
      const idx = letter === "x" ? -1 : [...letter].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const other = colNodes.get(idx);
      if (other && other !== cn) list.push(other);
      for (const r of rowsOf.get(idx) ?? []) list.push(byKey.get(cellKey(idx, r))!);
    }
    deps.set(cn.key, list);
  }
  const order: Node[] = [];
  const cyclic = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const walk = (start: Node): void => {
    if (state.has(start.key)) return;
    const stack: { n: Node; i: number }[] = [{ n: start, i: 0 }];
    state.set(start.key, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const list = deps.get(top.n.key) ?? [];
      if (top.i >= list.length) {
        stack.pop();
        state.set(top.n.key, 2);
        order.push(top.n);
        continue;
      }
      const dep = list[top.i++];
      const s = state.get(dep.key);
      if (s === 1) for (let k = stack.findIndex((f) => f.n.key === dep.key); k < stack.length; k++) cyclic.add(stack[k].n.key);
      else if (s === undefined) {
        state.set(dep.key, 1);
        stack.push({ n: dep, i: 0 });
      }
    }
  };
  [...colNodes.values(), ...nodes].forEach(walk);
  return { order, cyclic, deps };
}

/** Why a formula written into cell (`row`, `col`) is refused, or null: a reference of its own would close a cycle. */
export function cellCycleReason(d: Dataset, cf: CellFormulas, row: number, col: number): string | null {
  const runCols = new Set(Object.entries(d.colFormulas ?? {}).filter(([, f]) => f.mode !== "never").map(([c]) => Number(c)));
  const plan = planCells(d, cf, runCols);
  const key = cellKey(col, row);
  if (!plan.cyclic.has(key)) return null;
  const name = (n: Node): string => (n.row < 0 ? `column ${d.data.labels[n.col]}` : `${channelLetter(n.col)}${n.row + 1}`);
  const path: Node[] = [];
  const seen = new Set<string>();
  let cur: Node | undefined = plan.order.find((n) => n.key === key);
  while (cur && !seen.has(cur.key)) {
    seen.add(cur.key);
    path.push(cur);
    cur = (plan.deps.get(cur.key) ?? []).find((n) => plan.cyclic.has(n.key));
  }
  return `This would create a circular dependency: ${[...path, ...(cur ? [cur] : [])].map(name).join(" → ")}.`;
}

function sheetByName(name: string): Dataset {
  const hits = sheetList().filter((x) => x.name === name);
  if (hits.length === 0) throw new Error(`${REF_ERROR} worksheet "${name}" is not in this project`);
  if (hits.length > 1) throw new Error(`#REF: more than one worksheet is named "${name}"`);
  if (hits[0].pending != null) throw new Error(`#REF: worksheet "${name}" is still loading`);
  return hits[0];
}

const text = (message: string): string => (/^#[A-Z/0]+[:!]?/.test(message) ? message.replace(/^#([A-Z/0]+)[:!]?\s*/, "#$1 — ") : `${errorKind(message)} — ${message}`);

/** `d` with every cell formula (and, interleaved in dependency order, every data column's kept formula) evaluated.
 *  `edits`: the cells just written, which narrows the pass to their dependents. `only`: one column formula (a trial). */
export function calcAll(d: Dataset, manual = false, only?: number): Dataset {
  // The cells just written (`dirtyCells`, set by the writer): a formula there is replaced by the value, and only the formulas depending on them run.
  const edits = d.dirtyCells;
  if (edits) d = dropCells({ ...d, dirtyCells: undefined }, edits);
  const cf = sanitizeCellFormulas(d.data.metadata?.[CELL_FORMULAS_KEY], d.data.labels.length - (d.formulas?.length ?? 0), d.data.time.length);
  if (!cf || only !== undefined) {
    const k = calcColumnFormulas(d, manual, only);
    return k.cellFormulaErrors ? { ...k, cellFormulaErrors: undefined } : k;
  }
  const nComputed = d.formulas?.length ?? 0;
  const baseCount = d.data.labels.length - nComputed;
  const runCols = new Set(Object.entries(d.colFormulas ?? {}).filter(([c, f]) => Number(c) < baseCount && (f.mode === "auto" || (manual && f.mode === "manual"))).map(([c]) => Number(c)));
  const plan = planCells(d, cf, runCols);
  // The nodes to run: all, or the dependents of `edits` (transitively), in plan order.
  let dirty: Set<string> | null = null;
  if (edits) {
    dirty = new Set();
    const hit = (ref: CellRef): boolean => {
      if (ref.sheet !== undefined && ref.sheet !== d.name) return false;
      const [r1, r2] = ref.to ? [Math.min(ref.row, ref.to.row), Math.max(ref.row, ref.to.row)] : [ref.row, ref.row];
      return edits.some((e) => e.col === ref.col && e.row >= r1 && e.row <= r2);
    };
    for (const n of plan.order) {
      const refs = n.row >= 0 ? parse(cf[String(n.col)][String(n.row)]).refs : null;
      const own = refs ? refs.some(hit) : edits.some((e) => referencedColumns(d.colFormulas![n.col].expr).letters.includes(e.col < 0 ? "x" : channelLetter(e.col)));
      if (own || (plan.deps.get(n.key) ?? []).some((x) => dirty!.has(x.key))) dirty.add(n.key);
    }
    if (dirty.size === 0) return d;
  }
  let values = d.data.values;
  const owned = new Set<number>();
  let work: Dataset = d;
  const errors: Record<string, string> = {};
  const errIndex = new ErrorIndex();
  const others = new Map<string, ErrorIndex>(); // the error cells of the worksheets read, built once per pass
  const fail = (key: string, why: string): void => void ((errors[key] = why), errIndex.set(key, why));
  if (dirty) for (const [k, v] of Object.entries(d.cellFormulaErrors ?? {})) if (k !== "*" && !dirty.has(k)) fail(k, v);
  /** The error a formula would pass on: the first error cell among the cells and ranges it reads, or undefined. */
  const readError = (refs: readonly CellRef[]): string | undefined => {
    for (const ref of refs) {
      const own = ref.sheet === undefined || ref.sheet === d.name;
      let idx = errIndex;
      if (!own) {
        if (!others.has(ref.sheet!)) others.set(ref.sheet!, new ErrorIndex(sheetByName(ref.sheet!).cellFormulaErrors));
        idx = others.get(ref.sheet!)!;
      }
      const [r1, r2] = ref.to ? [Math.min(ref.row, ref.to.row), Math.max(ref.row, ref.to.row)] : [ref.row, ref.row];
      const hit = ref.col < 0 ? undefined : idx.first(ref.col, r1, r2);
      if (hit) return passedOn(addressOf(ref.col, hit.row), hit.why, own ? undefined : ref.sheet);
    }
    return undefined;
  };
  const keptErrors: Record<string, string> = {};
  const live = (sheet: string | undefined, col: number): number[] => {
    if (sheet !== undefined && sheet !== d.name) {
      const o = sheetByName(sheet);
      const n = o.data.time.length;
      if (col >= o.data.labels.length - (o.formulas?.length ?? 0) && col >= 0) throw new Error(`#REF: ${sheet} has no column ${channelLetter(col)}`);
      return view((r) => (col < 0 ? o.data.time[r] : (o.data.values[r]?.[col] ?? NaN)), n);
    }
    if (col >= baseCount) throw new Error(`#REF: no column ${channelLetter(col)}`);
    return view((r) => (col < 0 ? work.data.time[r] : (values[r]?.[col] ?? NaN)), d.data.time.length);
  };
  for (const n of plan.order) {
    if (dirty && !dirty.has(n.key)) continue;
    if (n.row < 0) {
      const k = calcColumnFormulas({ ...work, data: { ...work.data, values } }, manual, n.col);
      values = k.data.values;
      owned.clear();
      for (const [label, e] of Object.entries(k.formulaErrors ?? {})) keptErrors[label] = e;
      if (plan.cyclic.has(n.key)) keptErrors[d.data.labels[n.col]] = `circular: ${d.data.labels[n.col]} and a cell it reads depend on each other`;
      else {
        const spread = propagateIntoColumn(d, work, values, n.col, errIndex, manual); // a formula that combines rows over error cells is that error
        if (spread) {
          values = spread.values;
          keptErrors[d.data.labels[n.col]] = spread.why;
        }
      }
      continue;
    }
    const p = parse(cf[String(n.col)][String(n.row)]);
    let v = Number.NaN;
    let why: string | undefined = plan.cyclic.has(n.key) ? "#CYCLE — this cell depends on itself through the cells it reads" : p.error && text(p.error);
    if (!why) {
      try {
        why = readError(p.refs); // an error cell read is passed on: never a partial sum over what is left
      } catch (e) {
        why = text(e instanceof Error ? e.message : String(e));
      }
    }
    if (!why && p.fn) {
      try {
        const columns: Record<string, number[]> = {};
        p.names.forEach((nm, i) => (columns[`__q${i}`] = live(nm.sheet, nm.col)));
        v = p.fn({}, { row: n.row, rowCount: d.data.time.length, columns });
        if (!Number.isFinite(v) && !Number.isNaN(v)) {
          why = "#DIV/0 — the result is infinite (a division by zero)";
          v = Number.NaN;
        }
      } catch (e) {
        why = text(e instanceof Error ? e.message : String(e));
      }
    }
    if (why) {
      fail(n.key, why);
      v = Number.NaN;
    }
    if (!owned.has(n.row)) {
      if (values === d.data.values) values = values.slice();
      values[n.row] = values[n.row].slice();
      owned.add(n.row);
    }
    values[n.row][n.col] = v;
  }
  work = { ...work, data: { ...work.data, values } };
  const kept: Record<string, string> = {};
  const rerun = (label: string): boolean => plan.order.some((n) => n.row < 0 && (!dirty || dirty.has(n.key)) && d.data.labels[n.col] === label);
  if (dirty) for (const [label, e] of Object.entries(d.formulaErrors ?? {})) if (d.data.labels.indexOf(label) < baseCount && !rerun(label)) kept[label] = e;
  Object.assign(kept, keptErrors);
  return { ...work, formulaErrors: d.colFormulas ? (Object.keys(kept).length ? kept : undefined) : d.formulaErrors, cellFormulaErrors: Object.keys(errors).length ? errors : undefined };
}

/** Names of the other worksheets whose cells `d` reads. */
export function sheetsReadBy(d: Dataset): string[] {
  const cf = d.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  const names = new Set<string>();
  for (const rows of Object.values(cf ?? {})) for (const t of Object.values(rows)) if (typeof t === "string") for (const s of sheetsRead(t)) if (s !== d.name) names.add(s);
  return [...names];
}
