// The Stat Stage bar chart of an Origin grouped / stacked column layer
// (`OriginFigure.bar_layout`), split out of `./originFigureSelection` to keep
// that module under the `.ts` size ceiling. Lazy half, like its importer.

import type { StatPicks } from "./plotviewSanitize";
import { statAxisSeed } from "./originStatAxes";
import { statColRefs, type StatCols } from "./statPicks";
import { CATEGORY_CHART } from "./originCategoryJoin";
import type { Dataset, OriginCurve, OriginFigure } from "./types";

type ChartState = { statMode?: true; statPicks?: StatPicks; statShowGroupN?: false };

/** Both charts draw ONE row per bar (a category's own value, never a sample), so "n=1" over every bar says nothing: the counts
 *  start off (the stage's switch still shows them). The next page starts from a new plot's view (`store/originApplyReset.ts`), counts on. */
const ONE_ROW_BARS = { statShowGroupN: false } as const;

/** The Stat Stage bar chart of `figure.bar_categories` on the dataset `originCategoryJoin.categoryChartData`
 *  built: grouped by its categorical channel 0, one series per curve channel (error channels ride as the
 *  dataset's error roles), the layout and Y range of `figureBarState`. `{}` on any other dataset. */
export function categoryBarState(figure: OriginFigure, ds: Dataset): ChartState {
  if ((ds.data.metadata ?? {})[CATEGORY_CHART] !== true || !ds.data.cat_levels?.[0]) return {};
  const { bar_layout: layout, y_from: lo, y_to: hi } = figure;
  const valueRange: [number, number] | undefined = !figure.y_log && lo < hi ? [lo, hi] : undefined;
  const shape = { barStack: layout !== "grouped", barPercent: layout === "percent", valueRange };
  const { dist2Extra } = statAxisSeed(figure, "bar", undefined);
  const cols: StatCols = { group: 0, group2: null, value: 1, facet: null, color: null };
  return { statMode: true, ...ONE_ROW_BARS, statPicks: { mode: "bar", pageTitles: true, ...shape, ...(dist2Extra ? { dist2Extra } : {}), cols: statColRefs(ds, cols) } };
}

/** Origin's grouped / stacked / 100 % stacked column chart
 *  (`OriginFigure.bar_layout`, io/origin_project/opju_bar_kinds.py): the Stat
 *  Stage bar chart grouped by the curves' one X column, one category per row
 *  (the importer proved the X unique and evenly spaced), one series per
 *  plotted Y, on the layer's own linear Y range (`valueRange`). A text X that
 *  never became numeric is the row index (`.time`), as `isDefaultX` reads it. */
export function figureBarState(
  figure: OriginFigure,
  curves: OriginCurve[],
  meta: Record<string, unknown>,
  letters: string[],
  ds: Dataset,
): ChartState {
  const xName = String(meta.x_column_name ?? "");
  const x = curves[0].x;
  // Only the sheet's own X (as the importer requires): the stage offers no
  // other numeric column as a group (`statPicks.withPickedXGroup`).
  if (xName ? x !== xName : letters.includes(x)) return {};
  const value = letters.indexOf(curves[0].y);
  if (value < 0 || curves.some((c) => c.x !== x || c.book !== curves[0].book)) return {};
  const cols: StatCols = { group: -1, group2: null, value, facet: null, color: null };
  const { bar_layout: layout, y_from: lo, y_to: hi } = figure;
  const valueRange: [number, number] | undefined = !figure.y_log && lo < hi ? [lo, hi] : undefined;
  const shape = { barStack: layout !== "grouped", barPercent: layout === "percent", valueRange };
  // the page's axis titles, by the rule every Stat mode uses (decoded text, proven blank, else the generic label)
  const { dist2Extra } = statAxisSeed(figure, "bar", undefined);
  return { statMode: true, ...ONE_ROW_BARS, statPicks: { mode: "bar", pageTitles: true, ...shape, ...(dist2Extra ? { dist2Extra } : {}), cols: statColRefs(ds, cols) } };
}
