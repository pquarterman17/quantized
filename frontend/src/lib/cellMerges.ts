// Merged cells (W30): a block of data cells drawn as one cell. DISPLAY ONLY: every cell keeps its own value, and formulas,
// plots, statistics, filters and CSV export read the stored values as before.
//
// STORED as a sparse sidecar under the private metadata key `CELL_MERGES_KEY` (`lib/rowSidecars.ts`), shaped like the cell
// notes: `{ [channel]: { [row]: id } }`, one entry per CELL of a block, all with the block's id (`channel` -1 is X, `row` a
// SOURCE row). Per cell, not per block, so the rows follow the one slicer (`sliceRowSidecars`: sort, filter-extract, insert,
// delete, move, split, duplicate) and the columns follow `remapDatasetChannels` with no call site of their own. A block is
// READ back as the rectangle its cells make; when they no longer make one (a sort moved a row, an insert split it, a column
// moved) the block is BROKEN and is not drawn: a value is never shown over rows it is not the value of. Every value is
// validated when it is READ.

import { CELL_MERGES_KEY } from "./rowSidecars";

export { CELL_MERGES_KEY };

/** `{ [channel]: { [row]: id } }` as stored (JSON object keys are strings). */
export type MergeMap = Record<string, Record<string, string>>;

/** Merged cells per sheet (the sidecar travels in every save); beyond it the edit is refused with a reason. */
export const MAX_MERGE_CELLS = 50_000;

const ID = /^m[0-9a-z]{1,8}$/;

/** The sidecar read defensively (a hand-edited file may hold anything): well-formed entries only. */
export function mergesOf(metadata: Record<string, unknown> | undefined): MergeMap {
  const raw = metadata?.[CELL_MERGES_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: MergeMap = {};
  for (const [chan, rows] of Object.entries(raw)) {
    if (!Number.isInteger(Number(chan)) || !rows || typeof rows !== "object" || Array.isArray(rows)) continue;
    for (const [row, id] of Object.entries(rows)) if (typeof id === "string" && ID.test(id) && Number.isInteger(Number(row)) && Number(row) >= 0) (out[chan] ??= {})[row] = id;
  }
  return out;
}

export const mergeCellCount = (map: MergeMap): number => Object.values(map).reduce((n, rows) => n + Object.keys(rows).length, 0);

/** One block: source rows `r0..r1` of channels `c0..c1`. `whole` is false for a BROKEN one (its cells no longer make a rectangle). */
export interface MergeBlock {
  id: string;
  r0: number;
  r1: number;
  c0: number;
  c1: number;
  whole: boolean;
}

/** The blocks the sidecar holds: the rectangle each id's cells span, `whole` when they fill it and it is at least two cells. */
export function blocksOf(map: MergeMap): MergeBlock[] {
  const spans = new Map<string, { r0: number; r1: number; c0: number; c1: number; n: number }>();
  for (const [chan, rows] of Object.entries(map)) {
    for (const [row, id] of Object.entries(rows)) {
      const c = Number(chan);
      const r = Number(row);
      const s = spans.get(id);
      if (!s) spans.set(id, { r0: r, r1: r, c0: c, c1: c, n: 1 });
      else {
        s.r0 = Math.min(s.r0, r);
        s.r1 = Math.max(s.r1, r);
        s.c0 = Math.min(s.c0, c);
        s.c1 = Math.max(s.c1, c);
        s.n += 1;
      }
    }
  }
  return [...spans].map(([id, s]) => ({ id, r0: s.r0, r1: s.r1, c0: s.c0, c1: s.c1, whole: s.n >= 2 && s.n === (s.r1 - s.r0 + 1) * (s.c1 - s.c0 + 1) }));
}

export interface MergeResult {
  /** The metadata with the change applied (the same object when nothing changed). */
  metadata: Record<string, unknown>;
  /** How many blocks were made or removed. */
  changed: number;
  refused?: string;
}

function write(metadata: Record<string, unknown>, map: MergeMap): Record<string, unknown> {
  const next = { ...metadata };
  if (mergeCellCount(map) > 0) next[CELL_MERGES_KEY] = map;
  else delete next[CELL_MERGES_KEY];
  return next;
}

/** Remove every block that holds any of the cells `cols` x `rows` (a block is removed whole, so none is left half drawn). */
function without(map: MergeMap, cols: readonly number[], rows: readonly number[]): { map: MergeMap; removed: number } {
  const hit = new Set<string>();
  for (const c of cols) for (const r of rows) {
    const id = map[c]?.[r];
    if (id) hit.add(id);
  }
  if (!hit.size) return { map, removed: 0 };
  const out: MergeMap = {};
  for (const [chan, cells] of Object.entries(map)) for (const [row, id] of Object.entries(cells)) if (!hit.has(id)) (out[chan] ??= {})[row] = id;
  return { map: out, removed: hit.size };
}

const nextId = (map: MergeMap): string => {
  const used = new Set(Object.values(map).flatMap((rows) => Object.values(rows)));
  for (let i = 1; ; i++) if (!used.has(`m${i.toString(36)}`)) return `m${i.toString(36)}`;
};

/** Merge the block `cols` x `rows` (source rows, contiguous; channels contiguous) into one cell. A block it overlaps is unmerged first. */
export function withMerge(metadata: Record<string, unknown>, cols: readonly number[], rows: readonly number[]): MergeResult {
  if (cols.length * rows.length < 2) return { metadata, changed: 0, refused: "select two or more cells to merge" };
  const contiguous = (xs: readonly number[]) => xs.every((x, i) => i === 0 || x === xs[i - 1] + 1);
  if (!contiguous(cols) || !contiguous(rows)) return { metadata, changed: 0, refused: "the cells to merge must be next to each other in the sheet: a filtered or sorted view separates them" };
  const { map, removed } = without(mergesOf(metadata), cols, rows);
  if (mergeCellCount(map) + cols.length * rows.length > MAX_MERGE_CELLS) return { metadata, changed: 0, refused: `a worksheet holds at most ${MAX_MERGE_CELLS.toLocaleString()} merged cells` };
  const id = nextId(map);
  for (const c of cols) for (const r of rows) (map[c] ??= {})[r] = id;
  return { metadata: write(metadata, map), changed: 1 + removed * 0 };
}

/** Merge each run of equal neighbours in column `col` (`texts`: the shown text of every source row; a blank never merges). */
export function withEqualNeighbours(metadata: Record<string, unknown>, col: number, texts: readonly string[]): MergeResult {
  let map = mergesOf(metadata);
  let changed = 0;
  let start = 0;
  const runs: [number, number][] = [];
  for (let r = 1; r <= texts.length; r++) {
    if (r === texts.length || texts[r] !== texts[start] || texts[start] === "") {
      if (r - start >= 2 && texts[start] !== "") runs.push([start, r - 1]);
      start = r;
    }
  }
  for (const [a, b] of runs) {
    const rows = Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const cleared = without(map, [col], rows);
    if (mergeCellCount(cleared.map) + rows.length > MAX_MERGE_CELLS) return { metadata: changed ? write(metadata, map) : metadata, changed, refused: `a worksheet holds at most ${MAX_MERGE_CELLS.toLocaleString()} merged cells` };
    map = cleared.map;
    const id = nextId(map);
    for (const r of rows) (map[col] ??= {})[r] = id;
    changed += 1;
  }
  return changed ? { metadata: write(metadata, map), changed } : { metadata, changed };
}

/** Unmerge every block that holds one of the cells `cols` x `rows`. */
export function withoutMerge(metadata: Record<string, unknown>, cols: readonly number[], rows: readonly number[]): MergeResult {
  const { map, removed } = without(mergesOf(metadata), cols, rows);
  return removed ? { metadata: write(metadata, map), changed: removed } : { metadata, changed: 0 };
}

/** A block as the grid draws it, in DISPLAY terms. */
export interface DrawnBlock extends MergeBlock {
  /** Display position of the first and last row. */
  p0: number;
  p1: number;
}

/** The blocks the current view can draw, and how many it cannot. A block is drawn when its rows stand one after another in the
 *  displayed `order` with none hidden between them and its columns are shown side by side: otherwise it is hidden by the view
 *  (a sort or filter that separates its rows, a hidden column inside it) and counted, so the sheet can say so. A BROKEN block
 *  (its cells no longer make a rectangle) is counted too. */
export function drawnBlocks(
  blocks: readonly MergeBlock[],
  order: readonly number[],
  hiddenRows: ReadonlySet<number>,
  hiddenCols: ReadonlySet<number>,
  columnsAdjacent: (c0: number, c1: number) => boolean,
): { drawn: DrawnBlock[]; hidden: number } {
  const pos = new Map<number, number>();
  order.forEach((r, p) => pos.set(r, p));
  const drawn: DrawnBlock[] = [];
  let hidden = 0;
  for (const b of blocks) {
    const p0 = pos.get(b.r0);
    let ok = b.whole && p0 !== undefined && columnsAdjacent(b.c0, b.c1);
    for (let r = b.r0; ok && r <= b.r1; r++) if (pos.get(r) !== (p0 as number) + (r - b.r0) || hiddenRows.has(r)) ok = false;
    for (let c = b.c0; ok && c <= b.c1; c++) if (hiddenCols.has(c)) ok = false;
    if (ok) drawn.push({ ...b, p0: p0 as number, p1: (p0 as number) + (b.r1 - b.r0) });
    else hidden += 1;
  }
  return { drawn, hidden };
}

/** The range `[top..bottom] x [left..right]` (display positions and channels) grown until no drawn block is cut by it. */
export function growToBlocks(rect: { top: number; bottom: number; left: number; right: number }, drawn: readonly DrawnBlock[]): { top: number; bottom: number; left: number; right: number } {
  let r = rect;
  for (let again = true; again; ) {
    again = false;
    for (const b of drawn) {
      const touches = b.p0 <= r.bottom && b.p1 >= r.top && b.c0 <= r.right && b.c1 >= r.left;
      if (!touches || (b.p0 >= r.top && b.p1 <= r.bottom && b.c0 >= r.left && b.c1 <= r.right)) continue;
      r = { top: Math.min(r.top, b.p0), bottom: Math.max(r.bottom, b.p1), left: Math.min(r.left, b.c0), right: Math.max(r.right, b.c1) };
      again = true;
    }
  }
  return r;
}

/** A cell range (display positions and channels) grown to cover every drawn block it cuts; the same range when none. A grown range
 *  puts the cursor on the first cell of the block. The view's hidden rows are not known here, so a block with one inside is
 *  taken as drawn: the grow can only be too generous, never leave a block half selected. */
export function growRangeToMerges<R extends { anchor: { pos: number; col: number }; focus: { pos: number; col: number } }>(
  range: R,
  metadata: Record<string, unknown> | undefined,
  order: readonly number[],
  hiddenCols: ReadonlySet<number>,
): R {
  const map = mergesOf(metadata);
  if (!Object.keys(map).length) return range;
  const { drawn } = drawnBlocks(blocksOf(map), order, new Set(), hiddenCols, () => true);
  const rect = { top: Math.min(range.anchor.pos, range.focus.pos), bottom: Math.max(range.anchor.pos, range.focus.pos), left: Math.min(range.anchor.col, range.focus.col), right: Math.max(range.anchor.col, range.focus.col) };
  const g = growToBlocks(rect, drawn);
  if (g.top === rect.top && g.bottom === rect.bottom && g.left === rect.left && g.right === rect.right) return range;
  return { ...range, anchor: { pos: g.bottom, col: g.right }, focus: { pos: g.top, col: g.left } };
}
