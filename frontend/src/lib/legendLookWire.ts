// The legend's look on the export wire: `text_fonts.legend` carries it beside the font (`calc/figure_legend_look.py`). Read through
// `readLegendLook`, so a damaged look sends nothing the server would refuse. Lengths: the frame in points (px x 0.75), the swatch and
// the row gap in ems of the legend's text, so both pictures keep the proportion whatever the two default sizes are. `plotted` is the
// request's series list (its channels): rows go as positions in it. Pinned against the canvas by `tests/fixtures/wire/legend_look.json`.
import { legendAutoText, legendRowOrder, readLegendLook } from "./legendLookRead";

const rowsOf = (plotted: readonly number[], keys: readonly number[]): number[] => keys.map((c) => plotted.indexOf(c)).filter((i) => i >= 0);

export function legendLookWire(raw: unknown, plotted?: readonly number[]): Record<string, unknown> {
  const l = readLegendLook(raw);
  if (!l) return {};
  const w: Record<string, unknown> = {
    family: l.family, color: l.color ?? legendAutoText(l), frame_color: l.frameColor, bg: l.bg, bg_alpha: l.bgOpacity,
    frame_width: l.frameWidth === undefined ? undefined : l.frameWidth * 0.75,
    columns: l.oneRow ? undefined : l.columns, one_row: l.oneRow, swatch_len: l.swatch, row_gap: l.gap,
  };
  if (plotted) {
    if (l.order) w.rows = legendRowOrder(l, plotted, plotted.map((_, i) => i)); // every slot, the user's rows first
    if (l.hide) w.hide = rowsOf(plotted, l.hide);
  }
  return Object.fromEntries(Object.entries(w).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));
}
