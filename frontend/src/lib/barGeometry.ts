// How wide the bars of a statistics bar chart are and where they stand in their category slot: ONE rule for the canvas (`statRenderBar`,
// the double-click `statBarHit`) and the export (`calc/figure_bar_geometry.py`, drawn by `calc/figure_categorical.py`), pinned by
// `tests/fixtures/wire/bar_geometry.json` (this file's test and `tests/test_bar_geometry.py` load it).
//
//  - A category's bars together take BAR_CLUSTER of its slot, centred on it; each series gets an equal share of that, and the bar fills
//    BAR_FILL of its share (the gap between bars). One series or a stack is one bar of BAR_CLUSTER * BAR_FILL.
//  - Origin's own page agrees on the cluster: on `生化指标非线性` `zongdanbai` the three bars of a group span 0.81 of the slot (Origin's
//    saved picture, 200 px wide, a slot is 45.5 px) and stand at the offsets below; that picture shows the bars touching (BAR_FILL 1),
//    which is Origin's own gap setting, not read for this plot.
//  - The error bar's cap is BAR_CAP of the slot wide on both (the picture: 3 px of 45.5; the export's 3 pt cap at the default size).
export const BAR_CLUSTER = 0.8;
export const BAR_FILL = 0.85;
export const BAR_CAP = 0.06;

export interface BarBox {
  /** The bar's centre from the slot's centre, in slots. */
  offset: number;
  /** The bar's width, in slots. */
  width: number;
}

/** The bars of one category: one per series side by side, or a single bar when stacked. */
export function barGeometry(nSeries: number, stacked: boolean): BarBox[] {
  if (stacked) return [{ offset: 0, width: BAR_CLUSTER * BAR_FILL }];
  const share = BAR_CLUSTER / Math.max(1, nSeries);
  return Array.from({ length: Math.max(0, nSeries) }, (_, i) => ({ offset: (i - (nSeries - 1) / 2) * share, width: share * BAR_FILL }));
}
