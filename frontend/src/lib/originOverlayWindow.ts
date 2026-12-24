// Origin's plot range on an overlay (F-480): the overlay stacks one block of rows per (book, X column) (`assembleOverlay`), so a
// plot-level `PlotView.rowRange` (positions in ONE sheet) cannot stand for it. The window is cut here instead: every row of a
// block whose SOURCE row lies outside it gets no x and no values, so it is neither drawn nor ranges an axis, exactly the
// "hidden row" rule of `lib/plotRowWindow`. Block order and sizes are `assembleOverlay`'s, rebuilt from the same bound curves.
//
// Lazy with its only importer, `lib/originOverlayFigure`.

import { excludedSet } from "./rowstate";
import type { DataStruct } from "./types";
import type { OverlayBound } from "./originOverlay";

/** `overlay` with every row outside the 0-based inclusive `window` (counted in each block's own source rows) blanked. */
export function windowOverlay(overlay: DataStruct, bound: readonly OverlayBound[], window: { from: number; to: number }): DataStruct {
  const seen = new Set<string>();
  let start = 0;
  const time = overlay.time.slice();
  const values = overlay.values.map((row) => row.slice());
  for (const b of bound) {
    const key = `${b.ds.id}#${b.xText ? `t:${b.xText}` : b.xCh}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const n = b.ds.data.time.length;
    for (let i = 0; i < n; i++) {
      if (i >= window.from && i <= window.to) continue;
      time[start + i] = NaN;
      values[start + i].fill(NaN);
    }
    start += n;
  }
  return { ...overlay, time, values };
}

/** The overlay rows of the rows excluded in the source books, by the same blocks. */
export function excludedOverlayRows(bound: readonly OverlayBound[]): number[] {
  const seen = new Set<string>();
  const out: number[] = [];
  let start = 0;
  for (const b of bound) {
    const key = `${b.ds.id}#${b.xText ? `t:${b.xText}` : b.xCh}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const r of excludedSet(b.ds)) out.push(start + r);
    start += b.ds.data.time.length;
  }
  return out;
}
