// The legend's look on the export wire: `text_fonts.legend` carries it beside the font (`calc/figure_legend_look.py`). Read through
// `readLegendLook`, so a damaged look sends nothing the server would refuse. Lengths: the frame in points (px x 0.75), the swatch and
// the row gap in ems of the legend's text, so both pictures keep the proportion whatever the two default sizes are. `plotted` is the
// request's series list (its channels): rows go as positions in it. The legends after the first ride along as `more`
// (`lib/moreLegends.ts`). `row_rich` is the spans of the first legend's row texts, by position (`calc/figure_legend_rich.py`). Pinned against the canvas by `tests/fixtures/wire/legend_look.json`.
import { moreLegendsWire } from "./moreLegends";
import { legendAutoText, legendRowOrder, readLegendLook, type LegendLook } from "./legendLookRead";

const rowsOf = (plotted: readonly number[], keys: readonly number[]): number[] => keys.map((c) => plotted.indexOf(c)).filter((i) => i >= 0);

const clean = (w: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(w).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));

/** The box keys of one look: the first legend's and each further legend's. */
export function lookKeys(l: LegendLook): Record<string, unknown> {
  return clean({
    family: l.family, color: l.color ?? legendAutoText(l), frame_color: l.frameColor, bg: l.bg, bg_alpha: l.bgOpacity,
    frame_width: l.frameWidth === undefined ? undefined : l.frameWidth * 0.75,
    columns: l.oneRow ? undefined : l.columns, one_row: l.oneRow, by_row: l.byRow, swatch_len: l.swatch, row_gap: l.gap,
  });
}

export function legendLookWire(raw: unknown, plotted?: readonly number[], more?: unknown): Record<string, unknown> {
  const l = readLegendLook(raw);
  const w: Record<string, unknown> = l ? lookKeys(l) : {};
  if (plotted && l) {
    if (l.order) w.rows = legendRowOrder(l, plotted, plotted.map((_, i) => i)); // every slot, the user's rows first
    if (l.hide) w.hide = rowsOf(plotted, l.hide);
    if (l.rich) w.row_rich = Object.fromEntries(Object.entries(l.rich).flatMap(([c, v]) => (plotted.includes(+c) ? [[plotted.indexOf(+c), v]] : []))); // by position, as `rows`: the spans of a row's text
  }
  if (plotted && more) w.more = moreLegendsWire(more, plotted, lookKeys);
  return clean(w);
}
