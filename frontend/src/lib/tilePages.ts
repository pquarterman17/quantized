// Tile windows when one of them shows a spatial page (an Origin graph window of several panels).
//
// The even grid of `tileLayout` hands every window the same cell. At 800 x 600 two windows are 286 px wide, and a
// page of three panels drawn there is tiny and its texts run into each other (soil deep `Graph20`, 2026-12-06).
// A page window asks for more than a plain plot: when the even cell is below `PAGE_MIN`, the other windows keep their
// own minimum and the page windows take the rest, along the axis that fits the page's minimum best. When the even
// cell already suffices this returns null and the grid stands. Pure.

import type { WindowGeometry } from "./plotview";

export const TILE_GUTTER = 6;
export const TILE_MIN_W = 200;
export const TILE_MIN_H = 140;
/** What a page window is given when the stage can: below this its panels' titles and tick numbers meet. */
export const PAGE_MIN = { w: 420, h: 300 } as const;
/** More windows than this tile as the even grid (a page cannot be favoured among many cells). */
const MAX_FAVOURED = 4;

/** Sizes along one axis for the windows in `free` px: an even share, a window whose own minimum is larger keeping that
 *  minimum. When the minimums do not all fit, the others keep theirs and the pages share what is left. */
export function splitAxis(free: number, isPage: readonly boolean[], pageMin: number, otherMin: number): number[] {
  const mins = isPage.map((p) => (p ? pageMin : otherMin));
  const pages = isPage.filter(Boolean).length;
  const others = isPage.length - pages;
  if (mins.reduce((a, b) => a + b, 0) > free) {
    const page = (free - others * otherMin) / pages;
    return isPage.map((p) => (p ? page : otherMin));
  }
  const held = mins.map(() => false);
  let left = free;
  let open = mins.length;
  for (let moved = true; moved && open > 0; ) {
    moved = false;
    const even = left / open;
    mins.forEach((m, i) => {
      if (held[i] || m <= even) return;
      held[i] = true;
      left -= m;
      open--;
      moved = true;
    });
  }
  const even = open ? left / open : 0;
  return mins.map((m, i) => (held[i] ? m : even));
}

/** Cells in one row (`axis` "x") or one column ("y") with the gutters between them. */
function line(axis: "x" | "y", sizes: readonly number[], cross: number): WindowGeometry[] {
  let at = TILE_GUTTER;
  return sizes.map((s) => {
    const g = axis === "x" ? { x: at, y: TILE_GUTTER, w: s, h: cross } : { x: TILE_GUTTER, y: at, w: cross, h: s };
    at += s + TILE_GUTTER;
    return g;
  });
}

/** The layout of `isPage.length` windows in `bounds` that gives the page windows room, or null for "use the even grid". */
export function tileWithPages(
  bounds: { width: number; height: number },
  isPage: readonly boolean[],
  grid: readonly WindowGeometry[],
): WindowGeometry[] | null {
  const n = isPage.length;
  if (n < 2 || n > MAX_FAVOURED || !isPage.some(Boolean)) return null;
  if (grid.every((g, i) => !isPage[i] || (g.w >= PAGE_MIN.w && g.h >= PAGE_MIN.h))) return null;
  const freeW = bounds.width - TILE_GUTTER * (n + 1);
  const freeH = bounds.height - TILE_GUTTER * (n + 1);
  const crossH = bounds.height - 2 * TILE_GUTTER;
  const crossW = bounds.width - 2 * TILE_GUTTER;
  const widths = splitAxis(freeW, isPage, PAGE_MIN.w, TILE_MIN_W);
  const heights = splitAxis(freeH, isPage, PAGE_MIN.h, TILE_MIN_H);
  const pageW = Math.max(...widths.filter((_, i) => isPage[i]));
  const pageH = Math.max(...heights.filter((_, i) => isPage[i]));
  // how many page minimums fit; a row wins a near tie (windows side by side is the usual tile)
  const fit = (w: number, h: number): number => Math.min(w / PAGE_MIN.w, h / PAGE_MIN.h);
  return fit(pageW, crossH) * 1.1 >= fit(crossW, pageH) ? line("x", widths, crossH) : line("y", heights, crossW);
}
