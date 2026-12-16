// The data labels of an imported Origin column / bar plot as a `SeriesStyle` (F-1270). Lazy, with its caller (`originCurveText`).
// What is drawn, and how: `lib/barValueOrigin.ts` (screen) and `calc/figure_bar_value_origin*.py` (export).
//
// Fail closed, per PAGE: if any plot of the figure has labels the decoder could not prove (`dataLabels.refused`: a position, form, format or
// colour no specimen proves), the whole page draws no labels, so a page never shows some of Origin's labels and silently drops others. On a stacked
// plot only the CENTRED label is read (the middle of the plot's own segment; TEA Graph9): where a stacked segment's "outside end" stands was never measured.

import { ratioOf, tickOf } from "./originTextSize";
import type { OriginCurve, OriginFigure } from "./originFigureTypes";
import type { SeriesStyle } from "./seriesStyleTypes";

type LabelPage = Pick<OriginFigure, "curves" | "text_pt">;

/** The page's text sizes with the tick size of the VALUE axis (Origin's Y axis, `tick_y`, on a column and on a horizontal bar alike: TEA Graph13 has 24 pt on its
 *  category axis and 18 pt on its value axis, and its 20 pt labels read about the size of the 18 pt numbers) where the page states one. */
function valueAxisText(t: LabelPage["text_pt"]): LabelPage["text_pt"] {
  return t?.tick_y ? { ...t, tick: t.tick_y } : t;
}

/** The `SeriesStyle` keys of `curve`'s data labels; `{}` when it has none or the page may not draw them. */
export function originBarLabelFields(curve: Pick<OriginCurve, "dataLabels" | "barStack">, figure?: Partial<LabelPage>): Partial<SeriesStyle> {
  const d = curve.dataLabels;
  const unproven = (c: Pick<OriginCurve, "dataLabels" | "barStack">): boolean => !!c.dataLabels && (!!c.dataLabels.refused || (!!c.barStack && c.dataLabels.position !== "centre"));
  if (!d || d.what !== "y" || unproven(curve) || figure?.curves?.some(unproven)) return {};
  const position = d.position === "end" ? "outside" : d.position === "centre" ? "centre" : null;
  if (!position || typeof d.size !== "number") return {};
  const [dx, dy] = d.offset ?? [0, 0];
  const out: Partial<SeriesStyle> = {
    barValueOrigin: { position, ratio: ratioOf(d.size, tickOf(valueAxisText(figure?.text_pt))), dx, dy, ...(d.format === "#%" ? { percent: true as const } : {}) },
  };
  if (typeof d.color === "string" && /^#[0-9a-fA-F]{6}$/.test(d.color)) out.barValueColor = d.color;
  return out;
}
