// Walkthrough leftover of U1: shrinking the browser window shrinks a docked column, and shares are
// fractions, so a window that had its minimum (MIN_COLUMN_WINDOW_PX) can fall under it with nobody
// having touched the layout. Pure: `(layout, oldLengthPx, newLengthPx) -> layout`; unchanged (the same
// object) when nothing was pushed under the minimum BY THE RESIZE. A window the user had dragged small
// (under the minimum before the resize) is theirs and left alone, as in columnFit.
//
// It reuses `fitMinHeight` with the layout as its own "before": every other window's floor is then what
// it has now (up to the minimum), so a window that has room gives some up and none is taken below a size
// the user chose.

import { fitMinHeight, MIN_COLUMN_WINDOW_PX } from "./columnFit";
import { stackOf } from "./ops";
import type { Slot, WindowLayoutV1 } from "./types";

const COLUMNS: Slot[] = ["left", "right"];

export function refitColumns(layout: WindowLayoutV1, oldLengthPx: number, newLengthPx: number): WindowLayoutV1 {
  if (!(oldLengthPx > 0) || !(newLengthPx > 0) || !Number.isFinite(oldLengthPx) || !Number.isFinite(newLengthPx) || newLengthPx >= oldLengthPx) return layout;
  let cur = layout;
  for (const slot of COLUMNS) {
    for (const ref of stackOf(layout, slot)) {
      const share = layout.placements[ref]!.share;
      const had = share * oldLengthPx >= MIN_COLUMN_WINDOW_PX - 0.5;
      if (!had) continue; // already under the minimum before the resize: the user's size
      if (cur.placements[ref]!.share * newLengthPx >= MIN_COLUMN_WINDOW_PX - 0.5) continue;
      cur = fitMinHeight(cur, cur, ref, newLengthPx).layout;
    }
  }
  return cur;
}
