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
export function barGeometry(nSeries: number, stacked: boolean, rule: BarRule = DEFAULT_BAR_RULE): BarBox[] {
  if (stacked) return [{ offset: 0, width: rule.cluster * rule.fill }];
  const share = rule.cluster / Math.max(1, nSeries);
  return Array.from({ length: Math.max(0, nSeries) }, (_, i) => ({ offset: (i - (nSeries - 1) / 2) * share, width: share * rule.fill }));
}

/** The bar width and gap a plot chose (S58): `cluster` is the share of the slot a category's bars take together, `fill` the share of its
 *  own part each bar fills. The defaults are the constants above (80 percent, 15 percent gap). */
export interface BarRule {
  cluster: number;
  fill: number;
}
export const DEFAULT_BAR_RULE: BarRule = { cluster: BAR_CLUSTER, fill: BAR_FILL };
export const DEFAULT_BAR_WIDTH = 80; // percent of the slot (BAR_CLUSTER)
export const DEFAULT_BAR_GAP = 15; // percent of a bar's part (1 - BAR_FILL)

/** The rule for a plot's marks (`barWidth` and `barGap` in percent; absent = the defaults). */
export function barRule(m: { barWidth?: number; barGap?: number } | null | undefined): BarRule {
  if (!m || (m.barWidth === undefined && m.barGap === undefined)) return DEFAULT_BAR_RULE;
  return { cluster: (m.barWidth ?? DEFAULT_BAR_WIDTH) / 100, fill: 1 - (m.barGap ?? DEFAULT_BAR_GAP) / 100 };
}

/** The export request's `bar_width` / `bar_gap`: only what the plot chose. */
export function barRuleWire(m: { barWidth?: number; barGap?: number } | null | undefined): { bar_width?: number; bar_gap?: number } {
  return { ...(m?.barWidth !== undefined ? { bar_width: m.barWidth } : {}), ...(m?.barGap !== undefined ? { bar_gap: m.barGap } : {}) };
}

/** `barWidth` / `barGap` of the marks `m`, as the resolved marks carry them: only a value other than the default. */
export function barRuleFields(m: { barWidth?: number; barGap?: number }): { barWidth?: number; barGap?: number } {
  return {
    ...(m.barWidth !== undefined && m.barWidth !== DEFAULT_BAR_WIDTH ? { barWidth: m.barWidth } : {}),
    ...(m.barGap !== undefined && m.barGap !== DEFAULT_BAR_GAP ? { barGap: m.barGap } : {}),
  };
}
