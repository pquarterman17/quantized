// Puts the look of a bar or an area (`lib/barLook.ts`) on the series `buildSeriesDefs` made: the fill (colour, opacity, pattern), the
// border and the bar width. Lazy (the marks chunk), so the eager series code makes one call and a plot with no look pays nothing.

import type uPlot from "uplot";

import { barLookSpec, barPaint } from "./barLook";
import { resolveDrawColor } from "./contrastColor";
import { seriesColor } from "./seriesStyleCycle";
import type { SeriesColors, SeriesDefArgs } from "./uplotSeries";

/** A bar series carries its share of the slot for `uplotBars.barPaths`. */
export type BarWidthSeries = uPlot.Series & { qzBarWidth?: number };

/** Opacity of a plain bar and of a plain area: `uplotSeries` (70 %) and `uplotFill.FILL_ALPHA_PCT` (25 %); the export's 0.7 and 0.25. */
const BAR_ALPHA = 0.7;
const AREA_ALPHA = 0.25;

/** Apply every series' look to `series` (index i + 1 is display series i) and to the `{vs}` bands. */
export function applyLooks(
  series: uPlot.Series[],
  bands: uPlot.Band[],
  args: Pick<SeriesDefArgs, "plotted" | "seriesStyles">,
  strokes: readonly string[],
  colors: SeriesColors,
): void {
  const plotted = args.plotted ?? [];
  const guard = (c: string): string => resolveDrawColor(c, colors.isDarkBg, colors.inkColor);
  args.seriesStyles?.forEach((style, i) => {
    const look = barLookSpec(style);
    const def = series[i + 1] as BarWidthSeries | undefined;
    if (!look || !def || !style) return;
    const stroke = strokes[i] ?? "";
    const resolve = (c: string): string => seriesColor(i, { color: c });
    if (style.bars) {
      const p = barPaint(look, stroke, def.width ?? 1, { resolve, guard, alpha: BAR_ALPHA });
      Object.assign(def, { fill: p.fill, stroke: p.stroke, width: p.width, qzBarWidth: look.barWidth });
      return;
    }
    const vs = style.fill && typeof style.fill === "object" ? plotted.indexOf(style.fill.vs) : -1;
    if (style.fill !== "under" && vs < 0) return;
    const p = barPaint(look, stroke, 0, { resolve, guard, alpha: AREA_ALPHA, area: true });
    if (style.fill === "under") def.fill = p.fill;
    if (vs >= 0 && vs !== i) {
      for (const b of bands) if (b.series[0] === i + 1 && b.series[1] === vs + 1 || b.series[0] === vs + 1 && b.series[1] === i + 1) b.fill = p.fill;
    }
  });
}
