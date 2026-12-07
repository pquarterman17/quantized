// "Tile all" with a page in it (lib/tilePages.ts is the same rule for the classic floating windows).
//
// The centre grid gives every window an equal column: at 800 x 600 two windows are about 286 px wide, and a page of
// three panels drawn there is tiny and its texts run into each other (soil deep `Graph20`, 2026-12-06). When the equal
// column is below `PAGE_MIN.w`, the windows sit in a ROW (up to three, which is the grid's own single row) with shares
// that keep the other windows at their minimum and give the page windows the rest. Pure: `(layout, ...) -> layout`;
// the same object when nothing changes.

import { PAGE_MIN, TILE_GUTTER, TILE_MIN_W, splitAxis } from "../tilePages";
import type { WindowLayoutV1, WindowRef } from "./types";

/** `layout` after `tileAll(refs)`, its centre row re-weighted so a page window has room in a centre `centreWidth` px wide. */
export function weightPageShares(
  layout: WindowLayoutV1,
  refs: readonly WindowRef[],
  isPage: (ref: WindowRef) => boolean,
  centreWidth: number,
): WindowLayoutV1 {
  const n = refs.length;
  const flags = refs.map(isPage);
  if (n < 2 || n > 3 || !flags.some(Boolean) || !(centreWidth > 0)) return layout;
  if ((centreWidth - TILE_GUTTER * (n + 1)) / n >= PAGE_MIN.w) return layout;
  const widths = splitAxis(centreWidth - TILE_GUTTER * (n + 1), flags, PAGE_MIN.w, TILE_MIN_W);
  const total = widths.reduce((a, b) => a + b, 0);
  const placements = { ...layout.placements };
  refs.forEach((r, i) => {
    const p = placements[r];
    if (p) placements[r] = { ...p, share: widths[i] / total };
  });
  return { ...layout, placements, centre: "row" };
}
