// How a panel window's cells are laid out for DISPLAY in the room the window has. The saved layout ("row", "column", "grid") says how
// the cells are ordered and how they export; it is never rewritten. A "row" of six cells in a 330 px window would draw six 50 px
// cells whose frames hold no numbers, so when the window cannot give each column `MIN_CELL_W` px the columns are reduced and the
// cells wrap into more rows (the same order, left to right then down); a window wide or tall for its cells is re-gridded so no cell is a sliver. When even that cannot give each row `MIN_CELL_H` px the rows
// keep that height and the window's body scrolls. A window not measured yet (width 0: first render, jsdom) shows the saved shape.
// Pure.

import { panelGridShape } from "./panelwindow";
import type { PanelLayout } from "./plotview";

/** The narrowest a cell is drawn: a frame of at least `cellNarrow`'s 48 px beside its Y numbers (lib/cellBandFit.ts), and its header. */
export const MIN_CELL_W = 120;
/** The least height of a cell: its 22 px header, a frame, the X numbers. */
export const MIN_CELL_H = 140;
/** The grid's gap and padding (`.qzk-panel-grid` in shell.css), px. */
const GAP_PX = 4;
const PAD_PX = 4;

export interface DisplayGrid {
  rows: number;
  cols: number;
  /** The shape differs from the saved layout's (cells wrapped to fit). */
  wrapped: boolean;
}

/** The tallest a cell is drawn beside its width (height / width) before another grid is looked for, and the widest beside its height. */
export const MAX_CELL_TALL = 1.6;
export const MAX_CELL_WIDE = 3;
/** The shape a plot cell is happiest in (height / width): the plot default's 3:4. */
const IDEAL_ASPECT = 0.75;

/** The cell a `rows` x `cols` grid gives in a body `width` x `height` px: its width, and its height (never under `MIN_CELL_H`, the body scrolls). */
function cellSize(rows: number, cols: number, width: number, height: number): { w: number; h: number } {
  const w = (width - 2 * PAD_PX - (cols - 1) * GAP_PX) / cols;
  const h = Math.max(MIN_CELL_H, (height - 2 * PAD_PX - (rows - 1) * GAP_PX) / rows);
  return { w, h };
}

/** How far a grid is from the ideal cell: the log of its aspect against `IDEAL_ASPECT`, plus a share for each cell the last row leaves empty. */
function gridCost(rows: number, cols: number, n: number, width: number, height: number): number {
  const { w, h } = cellSize(rows, cols, width, height);
  return Math.abs(Math.log(h / w / IDEAL_ASPECT)) + (0.25 * (rows * cols - n)) / n;
}

/** The grid for `n` cells in a window body `width` x `height` px. Columns the width cannot give `MIN_CELL_W` are dropped (cells wrap into more
 *  rows, same order). Then, when the height is known and the cells would be taller than `MAX_CELL_TALL` x their width or wider than
 *  `MAX_CELL_WIDE` x their height (six tall slivers in a row, six strips in a column), the columns that come nearest the plot's own shape are
 *  taken instead. A shortage of height is met by scrolling (`gridTracks`), not by another shape. */
export function displayGridShape(layout: PanelLayout, n: number, width: number, height = 0): DisplayGrid {
  const saved = panelGridShape(layout, n);
  if (n <= 0 || !(width > 0)) return { ...saved, wrapped: false };
  const room = (px: number, min: number): number => Math.max(1, Math.floor((px - 2 * PAD_PX + GAP_PX) / (min + GAP_PX)));
  const maxCols = Math.min(n, room(width, MIN_CELL_W));
  let { rows, cols } = saved;
  if (cols > maxCols) {
    cols = maxCols;
    rows = Math.ceil(n / cols);
  }
  if (n > 1 && height > 0) {
    const { w, h } = cellSize(rows, cols, width, height);
    if (h > MAX_CELL_TALL * w || w > MAX_CELL_WIDE * h) {
      let best = { rows, cols, cost: gridCost(rows, cols, n, width, height) };
      for (let c = 1; c <= maxCols; c++) {
        const r = Math.ceil(n / c);
        const cost = gridCost(r, c, n, width, height);
        if (cost < best.cost - 1e-9) best = { rows: r, cols: c, cost };
      }
      ({ rows, cols } = best);
    }
  }
  return { rows, cols, wrapped: rows !== saved.rows || cols !== saved.cols };
}

/** The CSS grid tracks for `shape`: columns share the width but keep `MIN_CELL_W`; rows share the height but keep `MIN_CELL_H`
 *  (the body scrolls once they cannot). */
export function gridTracks(shape: { rows: number; cols: number }): { gridTemplateColumns: string; gridTemplateRows: string } {
  return {
    gridTemplateColumns: `repeat(${shape.cols}, minmax(${MIN_CELL_W}px, 1fr))`,
    gridTemplateRows: `repeat(${shape.rows}, minmax(${MIN_CELL_H}px, 1fr))`,
  };
}
