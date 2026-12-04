// The look of a column chart over text categories (`OriginFigure.bar_categories`, wave 50): its curves are drawn from the dataset
// `originCategoryJoin` built, whose series are the curves in order (`ys[i]` is curve i), so the per-curve style the X-Y stage uses
// (`originCurveSeriesStyle`) is laid on those channels. The channel selection of such a page is null (its columns are not the book's),
// which is why the Stat Stage looks of `originBarLook.withBarSeriesLooks` need this one. Lazy, with the Origin apply half.

import { originCurveSeriesStyle } from "./originCurveText";
import type { OriginFigure, SeriesStyle } from "./types";

/** A selection-shaped `{ yKeys, styles, labels }` for `withBarSeriesLooks`: curve i's style on channel `ys[i]`; labels are the dataset's own. */
export function categoryLookSelection(
  figure: OriginFigure,
  ys: readonly number[],
): { yKeys: number[]; styles: Record<number, SeriesStyle>; labels: Record<number, string> } | null {
  const curves = figure.curves ?? [];
  if (!curves.length || curves.length !== ys.length) return null;
  const styles: Record<number, SeriesStyle> = {};
  curves.forEach((c, i) => {
    const st = originCurveSeriesStyle(c);
    if (st) styles[ys[i]] = st;
  });
  return { yKeys: [...ys], styles, labels: {} };
}
