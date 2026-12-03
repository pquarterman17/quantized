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

const views = new WeakMap<Dataset, Dataset>();

/** `book` with its X (the time channel) replaced by the 1-based row number; one copy per book object. */
export function rowNumberView(book: Dataset): Dataset {
  let view = views.get(book);
  if (!view) {
    // a distinct id: the overlay keys its blocks by (dataset id, X channel)
    view = { ...book, id: `${book.id}#rows`, data: { ...book.data, time: book.data.time.map((_, i) => i + 1) } };
    views.set(book, view);
  }
  return view;
}
