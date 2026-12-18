// How a panel window's cells are laid out for DISPLAY in the room the window has. The saved layout ("row", "column", "grid") says how
// the cells are ordered and how they export; it is never rewritten. A "row" of six cells in a 330 px window would draw six 50 px
// cells whose frames hold no numbers, so when the window cannot give each column `MIN_CELL_W` px the columns are reduced and the
// cells wrap into more rows (the same order, left to right then down). When even that cannot give each row `MIN_CELL_H` px the rows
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

/** The grid for `n` cells in a window body `width` px wide (a shortage of height is met by scrolling, `gridTracks`, not by another shape). */
export function displayGridShape(layout: PanelLayout, n: number, width: number): DisplayGrid {
  const saved = panelGridShape(layout, n);
  if (n <= 0 || !(width > 0) || saved.cols <= 1) return { ...saved, wrapped: false };
  const room = (px: number, min: number): number => Math.max(1, Math.floor((px - 2 * PAD_PX + GAP_PX) / (min + GAP_PX)));
  const cols = Math.min(saved.cols, room(width, MIN_CELL_W));
  if (cols === saved.cols) return { ...saved, wrapped: false };
  return { rows: Math.ceil(n / cols), cols, wrapped: true };
}

/** The CSS grid tracks for `shape`: columns share the width but keep `MIN_CELL_W`; rows share the height but keep `MIN_CELL_H`
 *  (the body scrolls once they cannot). */
export function gridTracks(shape: { rows: number; cols: number }): { gridTemplateColumns: string; gridTemplateRows: string } {
  return {
    gridTemplateColumns: `repeat(${shape.cols}, minmax(${MIN_CELL_W}px, 1fr))`,
    gridTemplateRows: `repeat(${shape.rows}, minmax(${MIN_CELL_H}px, 1fr))`,
  };
}
