// A plot against Origin's "Row Numbers" X (F-483). A curve whose record names no X column (record X id 0) is drawn by
// Origin against the row number 1, 2, ... n (COM: `DataPlot::GetDataPoints` of every such plot of SOP_meas reads x = 1, 2,
// ... n; LabTalk `xof(%C)` is the virtual "_A"). The backend states it as `OriginCurve.xRows` (`x` empty).
//
// The importer's own X for a book with no X column is the 0-based row index, one less, so a curve on row numbers is drawn
// only through the overlay builder, from a COPY of its book whose X is 1..n (the same pattern as a row-filtered curve,
// `lib/originRowFilter`): `figureChannelSelection` leaves it out of the plain path. The book itself keeps every row.
//
// LAZY: only `lib/originOverlayFigure` (the lazy apply body) imports this.

import type { Dataset, OriginCurve, OriginFigure } from "./types";

/** Does any curve of `figures` plot against row numbers? */
export function hasRowNumbers(...figures: (OriginFigure | undefined)[]): boolean {
  return figures.some((fig) => (fig?.curves ?? []).some((c: OriginCurve) => !!c.xRows));
}

const views = new WeakMap<Dataset, Map<string, Dataset>>();

/** `book` with its X (the time channel) replaced by Origin's X for a plot with no X column: the 1-based row number, or
 *  `start + i * step` for a column with a sampling interval (F-484; row `i` 0-based, so 1 and 1 are the row numbers). One
 *  copy per book object and interval. */
export function rowNumberView(book: Dataset, start = 1, step = 1): Dataset {
  let byInterval = views.get(book);
  if (!byInterval) views.set(book, (byInterval = new Map()));
  const key = `${start}:${step}`;
  let view = byInterval.get(key);
  if (!view) {
    // a distinct id per interval: the overlay keys its blocks by (dataset id, X channel)
    view = { ...book, id: `${book.id}#rows:${key}`, data: { ...book.data, time: book.data.time.map((_, i) => start + i * step) } };
    byInterval.set(key, view);
  }
  return view;
}
