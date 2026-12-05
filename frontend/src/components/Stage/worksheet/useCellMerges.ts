// Merged cells in the grid (W30): which cell of which row draws a block, and which cells it covers. The model is
// lib/cellMerges.ts; this turns it into what ONE row needs, for the windowed grid. A block whose first row (or first column)
// is scrolled out of the window is drawn by the first row (column) that IS rendered, so scrolling into the middle of a block
// still shows it. Off by default: a sheet with no merges costs one empty read.

import { useMemo } from "react";

import { graphBlocks, graphsOf } from "../../../lib/cellGraphs";
import { blocksOf, drawnBlocks, growToBlocks, mergesOf, type DrawnBlock } from "../../../lib/cellMerges";

/** What a row draws at one column of a merged block. */
export interface MergeDraw {
  /** The cell is part of a drawn block: its own value is not shown. */
  covered: true;
  /** Set on the one cell of this row that draws the block. */
  box?: { width: number; height: number; row: number; col: number; picture?: { row: number; col: number } };
}

export interface CellMerges {
  /** The block cell (row `r` at display position `pos`, column `col`) belongs to, or undefined. */
  of: (r: number, pos: number, col: number) => MergeDraw | undefined;
  /** Blocks the view cannot draw (a sort or filter separates their rows, a column inside is hidden, the cells no longer make a rectangle). */
  hidden: number;
  /** Pictures of graphs (lib/cellGraphs.ts) the view cannot draw, for the same reasons. */
  hiddenPictures: number;
  /** A display range grown to cover every drawn block it cuts. */
  grow: (rect: { top: number; bottom: number; left: number; right: number }) => { top: number; bottom: number; left: number; right: number };
  drawn: readonly DrawnBlock[];
}

const NONE: CellMerges = { of: () => undefined, hidden: 0, hiddenPictures: 0, grow: (r) => r, drawn: [] };

export function useCellMerges(p: {
  metadata: Record<string, unknown> | undefined;
  order: readonly number[];
  hiddenRows: ReadonlySet<number>;
  hiddenCols: ReadonlySet<number>;
  /** A text column sits between channels `c` and `c + 1` (it would split a block). */
  textBetween: (c: number) => boolean;
  /** The columns drawn in this window (pinned first), and the pinned ones. */
  renderedCols: readonly number[];
  pinned: ReadonlySet<number>;
  widthOf: (c: number) => number;
  rowHeight: number;
  /** Display position of the first rendered row. */
  firstPos: number;
  /** The sheet's source rows and value columns: a picture is cut at the last of each. */
  sheetRows?: number;
  sheetCols?: number;
}): CellMerges {
  const { metadata, order, hiddenRows, hiddenCols, textBetween, pinned } = p;
  const base = useMemo(() => {
    const blocks = blocksOf(mergesOf(metadata));
    const pics = graphBlocks(graphsOf(metadata), p.sheetRows ?? 0, p.sheetCols ?? 0);
    if (!blocks.length && !pics.length) return null;
    const adjacent = (c0: number, c1: number) => {
      for (let c = c0; c < c1; c++) if (textBetween(c)) return false;
      const isPinned = (c: number) => c < 0 || pinned.has(c);
      for (let c = c0; c <= c1; c++) if (isPinned(c) !== isPinned(c0)) return false; // a block never straddles the frozen edge
      return true;
    };
    const merged = drawnBlocks(blocks, order, hiddenRows, hiddenCols, adjacent);
    const pictured = drawnBlocks(pics, order, hiddenRows, hiddenCols, adjacent);
    const drawn = [...merged.drawn, ...pictured.drawn];
    const cells = new Map<string, DrawnBlock>();
    for (const b of drawn) for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) cells.set(`${c}:${r}`, b);
    return { drawn, hidden: merged.hidden, hiddenPictures: pictured.hidden, cells };
  }, [metadata, order, hiddenRows, hiddenCols, textBetween, pinned, p.sheetRows, p.sheetCols]);
  const { renderedCols, widthOf, rowHeight, firstPos } = p;
  return useMemo<CellMerges>(() => {
    if (!base) return NONE;
    const leftmost = (b: DrawnBlock) => renderedCols.filter((c) => c >= b.c0 && c <= b.c1).sort((x, y) => x - y)[0];
    return {
      drawn: base.drawn,
      hidden: base.hidden,
      hiddenPictures: base.hiddenPictures,
      grow: (rect) => growToBlocks(rect, base.drawn),
      of: (r, pos, col) => {
        const b = base.cells.get(`${col}:${r}`);
        if (!b) return undefined;
        if (pos !== Math.max(b.p0, firstPos) || col !== leftmost(b)) return { covered: true };
        let width = 0;
        for (let c = col; c <= b.c1; c++) width += widthOf(c);
        return { covered: true, box: { width, height: (b.p1 - pos + 1) * rowHeight, row: b.r0, col: b.c0, ...(b.id.startsWith("pic:") ? { picture: { row: b.r0, col: b.c0 } } : {}) } };
      },
    };
  }, [base, renderedCols, widthOf, rowHeight, firstPos]);
}
