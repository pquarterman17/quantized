// A graph shown inside a sheet (audit row W41), as in Origin: a picture of a graph laid over a block of cells. DISPLAY ONLY: every
// cell under it keeps its own value, and formulas, plots, statistics and exports read the stored values as before.
//
// STORED as a sparse sidecar under the private metadata key `CELL_GRAPHS_KEY` (`lib/rowSidecars.ts`), shaped like the cell notes:
// `{ [channel]: { [row]: "<rows>x<cols>:<kind>:<id>" } }`, ONE entry, at the ANCHOR cell (the block's top-left; channel -1 is X, `row` a
// SOURCE row). `kind` is `w` (a graph window, by its id) or `f` (a saved figure, by its id). It is outside the value matrix: the one row
// slicer moves the anchor with its row (sort, extract, insert, delete, move, split, duplicate), the columns follow `remapDatasetChannels`
// with no call site of their own, and a row removed at the anchor removes the picture. A row inserted or removed above it moves it; the
// block keeps its `rows x cols` size. Every value is validated when it is READ.

import { blocksOf, mergesOf, type MergeBlock } from "./cellMerges";
import { CELL_GRAPHS_KEY } from "./rowSidecars";

export { CELL_GRAPHS_KEY };

/** What a picture shows: an open graph window or a saved figure, by id. */
export interface CellGraph {
  /** SOURCE row and channel of the anchor cell (top-left); channel -1 is X. */
  row: number;
  col: number;
  rows: number;
  cols: number;
  kind: "window" | "figure";
  id: string;
}

export const MAX_GRAPH_ROWS = 200;
export const MAX_GRAPH_COLS = 60;
/** Pictures per sheet (the sidecar travels in every save); beyond it the insert is refused with a reason. */
export const MAX_GRAPHS = 50;
export const DEFAULT_GRAPH_ROWS = 10;
export const DEFAULT_GRAPH_COLS = 4;

const SPEC = /^([1-9]\d{0,2})x([1-9]\d?):([wf]):([\w.-]{1,80})$/;

const specOf = (g: Pick<CellGraph, "rows" | "cols" | "kind" | "id">): string => `${g.rows}x${g.cols}:${g.kind === "window" ? "w" : "f"}:${g.id}`;

function parse(chan: string, row: string, spec: unknown): CellGraph | null {
  const m = typeof spec === "string" ? SPEC.exec(spec) : null;
  const col = Number(chan);
  const r = Number(row);
  if (!m || !Number.isInteger(col) || col < -1 || !Number.isInteger(r) || r < 0) return null;
  const rows = Number(m[1]);
  const cols = Number(m[2]);
  if (rows > MAX_GRAPH_ROWS || cols > MAX_GRAPH_COLS) return null;
  return { row: r, col, rows, cols, kind: m[3] === "w" ? "window" : "figure", id: m[4] };
}

/** The pictures the sidecar holds, well-formed entries only (a hand-edited file may hold anything), left to right then top to bottom. */
export function graphsOf(metadata: Record<string, unknown> | undefined): CellGraph[] {
  const raw = metadata?.[CELL_GRAPHS_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const out: CellGraph[] = [];
  for (const [chan, rows] of Object.entries(raw)) {
    if (!rows || typeof rows !== "object" || Array.isArray(rows)) continue;
    for (const [row, spec] of Object.entries(rows)) {
      const g = parse(chan, row, spec);
      if (g) out.push(g);
    }
  }
  return out.slice(0, MAX_GRAPHS).sort((a, b) => a.col - b.col || a.row - b.row);
}

/** The picture's block of cells, cut at the sheet's last row and column (`nRows` source rows, `nCols` value columns); null when the anchor is outside it. */
export function graphBlock(g: CellGraph, nRows: number, nCols: number): MergeBlock | null {
  if (g.row >= nRows || g.col >= nCols) return null;
  return { id: `pic:${g.col}:${g.row}`, r0: g.row, r1: Math.min(g.row + g.rows - 1, nRows - 1), c0: g.col, c1: Math.min(g.col + g.cols - 1, nCols - 1), whole: true };
}

export const graphBlocks = (graphs: readonly CellGraph[], nRows: number, nCols: number): MergeBlock[] =>
  graphs.flatMap((g) => graphBlock(g, nRows, nCols) ?? []);

/** The picture whose block holds the cell (`col`, source row `row`), or undefined. */
export function graphCovering(metadata: Record<string, unknown> | undefined, row: number, col: number, nRows: number, nCols: number): CellGraph | undefined {
  return graphsOf(metadata).find((g) => {
    const b = graphBlock(g, nRows, nCols);
    return b !== null && row >= b.r0 && row <= b.r1 && col >= b.c0 && col <= b.c1;
  });
}

export interface GraphResult {
  /** The metadata with the change applied (the same object when nothing changed). */
  metadata: Record<string, unknown>;
  changed: boolean;
  refused?: string;
}

function write(metadata: Record<string, unknown>, list: readonly CellGraph[]): Record<string, unknown> {
  const next = { ...metadata };
  if (!list.length) {
    delete next[CELL_GRAPHS_KEY];
    return next;
  }
  const map: Record<string, Record<string, string>> = {};
  for (const g of list) (map[g.col] ??= {})[g.row] = specOf(g);
  next[CELL_GRAPHS_KEY] = map;
  return next;
}

const overlaps = (a: MergeBlock, b: MergeBlock): boolean => a.r0 <= b.r1 && b.r0 <= a.r1 && a.c0 <= b.c1 && b.c0 <= a.c1;

/** Put `g` on the sheet (an entry at the same anchor is replaced). Refused when it does not fit the sheet, lies over another picture or over a
 *  merged block, or when the sheet already holds `MAX_GRAPHS` pictures. */
export function withGraph(metadata: Record<string, unknown>, g: CellGraph, nRows: number, nCols: number): GraphResult {
  if (!Number.isInteger(g.row) || !Number.isInteger(g.col) || g.row < 0 || g.col < -1 || g.row >= nRows || g.col >= nCols) return { metadata, changed: false, refused: "that cell is outside the sheet" };
  if (!Number.isInteger(g.rows) || !Number.isInteger(g.cols) || g.rows < 1 || g.cols < 1 || g.rows > MAX_GRAPH_ROWS || g.cols > MAX_GRAPH_COLS) {
    return { metadata, changed: false, refused: `a picture spans 1 to ${MAX_GRAPH_ROWS} rows and 1 to ${MAX_GRAPH_COLS} columns` };
  }
  if (!/^[\w.-]{1,80}$/.test(g.id)) return { metadata, changed: false, refused: "that graph cannot be placed in a sheet" };
  if (g.row + g.rows > nRows) return { metadata, changed: false, refused: `the sheet has ${nRows - g.row} row${nRows - g.row === 1 ? "" : "s"} from there down; add rows or choose fewer rows` };
  if (g.col + g.cols - 1 > nCols - 1) return { metadata, changed: false, refused: `the sheet has ${nCols - g.col} column${nCols - g.col === 1 ? "" : "s"} from there right; choose fewer columns` };
  const others = graphsOf(metadata).filter((o) => !(o.row === g.row && o.col === g.col));
  if (others.length >= MAX_GRAPHS) return { metadata, changed: false, refused: `a worksheet holds at most ${MAX_GRAPHS} pictures` };
  const block = graphBlock(g, nRows, nCols) as MergeBlock;
  if (graphBlocks(others, nRows, nCols).some((o) => overlaps(block, o))) return { metadata, changed: false, refused: "another picture is already there" };
  if (blocksOf(mergesOf(metadata)).some((m) => overlaps(block, m))) return { metadata, changed: false, refused: "a merged block is there: unmerge it first" };
  return { metadata: write(metadata, [...others, g]), changed: true };
}

/** Remove the picture anchored at the cell. */
export function withoutGraph(metadata: Record<string, unknown>, row: number, col: number): GraphResult {
  const list = graphsOf(metadata);
  const rest = list.filter((g) => !(g.row === row && g.col === col));
  return rest.length === list.length ? { metadata, changed: false } : { metadata: write(metadata, rest), changed: true };
}
