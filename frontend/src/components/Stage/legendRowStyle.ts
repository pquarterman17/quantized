// One legend row's swatch colour and sample style — shared by the focused
// window's interactive `PlotLegend` and the unfocused window's read-only
// `windows/BackgroundLegend` (gap audit 2 #3), so a graph's legend cannot
// look different depending on which window has focus.

import { bodyIsEdge, openBody, resolveDrawColor } from "../../lib/contrastColor";
import { translucent } from "../../lib/uplotFill";
import { isFitSeries } from "../../lib/fitOverlayStyle";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import { resolveSeriesStyle, type SeriesCycle } from "../../lib/seriesStyleCycle";
import type { SeriesStyle } from "../../lib/types";

/** The canvas' excluded companion: line-free 5px hollow circles. */
const EXCLUDED_SAMPLE: SeriesStyle = { width: 0, marker: true, markerShape: "circle", markerSize: 5 };
/** A fit band's legend sample, as the export's legend draws it (`calc.figure_bar_look.area_swatch`): the confidence
 *  band a light filled box with a solid edge, the prediction band (edges 3 and 4) a dotted outline over a fainter
 *  fill, so the two swatches are told apart. Fills are the canvas' band shades (`uplotSeries`: 20 % and 10 %). */
const BAND_SAMPLE: SeriesStyle = { width: 1, fill: "under", fillAlpha: 0.2 };
const PREDICTION_BAND_SAMPLE: SeriesStyle = { width: 1, line: "dotted", fill: "under", fillAlpha: 0.1 };
/** A fit curve's legend sample: the thinner dashed line `uplotSeries` draws. */
const FIT_SAMPLE: SeriesStyle = { width: 1.2, line: "dashed" };
/** The initial-guess preview's legend sample: the dotted line `uplotSeries` draws. */
const PREVIEW_SAMPLE: SeriesStyle = { width: 1.2, line: "dotted" };
/** The canvas' selected-row companion: line-free 7px accent-filled circles. */
const SELECTED_SAMPLE: SeriesStyle = { width: 0, marker: true, markerShape: "circle", markerSize: 7 };
/** The peak markers: line-free 8px filled circles, as the canvas draws them and the export's legend. */
const PEAK_SAMPLE: SeriesStyle = { width: 0, marker: true, markerShape: "circle", markerSize: 8 };

/** Row `i`'s swatch colour and sample style. Keep the CSS token for default
 *  series (re-themes); use the resolved override colour when one is set, so
 *  the legend matches the line. A literal (non-token) override runs through
 *  the SAME contrast check the canvas stroke uses (`buildOpts`'s
 *  `resolveDrawColor` call). A fit band's entry takes its curve's colour (as
 *  the canvas draws it). A greyed "(left out)" companion is a dim marker; a
 *  "(selected)" companion is drawn in the accent, filled. */
export function legendRowStyle(
  s: PlotSeriesSpec,
  i: number,
  styleList: (SeriesStyle | undefined)[] | undefined,
  seriesCycle: SeriesCycle | undefined,
  isDarkBg: boolean,
  inkColor: string | undefined,
): { swatch: string; sample: SeriesStyle | undefined } {
  const ci = i - (s.band || s.part || 0); // a band edge / peak curve takes its fit curve's colour
  // The colour the plotted line uses: through `resolveSeriesStyle`, so a subgroup size colours the swatch too.
  const override = resolveSeriesStyle(styleList?.[ci], ci, seriesCycle ?? null)?.color;
  const full = s.selected
    ? "var(--accent)"
    : s.muted || s.partBase
      ? `var(${isDarkBg ? "--ink-dim-on-dark" : "--ink-dim-on-light"})`
      : override && !override.startsWith("--")
        ? resolveDrawColor(override, isDarkBg, inkColor)
        : override
          ? `var(${override})`
          : `var(--series-${(ci % 8) + 1})`;
  const swatch = s.part && !s.partBase ? translucent(full, 60) : full; // a peak is drawn at 60 % (uplotSeries)
  const sample = s.partBase
    ? PREVIEW_SAMPLE
    : s.selected
    ? SELECTED_SAMPLE
    : s.muted
      ? EXCLUDED_SAMPLE
      : s.kind === "points"
        ? PEAK_SAMPLE
      : s.band
        ? s.band >= 3
          ? PREDICTION_BAND_SAMPLE
          : BAND_SAMPLE
        : s.preview && !styleList?.[i]
          ? PREVIEW_SAMPLE
          : isFitSeries(s) && !styleList?.[i]
            ? FIT_SAMPLE
            : resolveSeriesStyle(styleList?.[i], i, seriesCycle ?? null);
  // Gap audit 4 review L9: a literal symbol edge / fill colour gets the canvas'
  // contrast check too (`uplotSeries` resolves them for `symbolPoints`).
  const lit = (c?: string) => (c && !c.startsWith("--") ? resolveDrawColor(c, isDarkBg, inkColor) : c);
  // A body that differs from its edge is drawn as stored (`symbolDetails.symbolPoints`): the edge is what stands out, so a white body
  // stays white (F-1800). One in the edge's colour is a solid symbol and follows it.
  const fill = sample?.markerFillColor;
  const edge = sample?.markerEdge ?? sample?.color;
  const body = fill && (bodyIsEdge(edge, fill) ? lit(fill) : openBody(edge, lit(edge), fill));
  return { swatch, sample: sample && { ...sample, markerEdge: lit(sample.markerEdge), ...(fill ? { markerFillColor: body } : {}) } };
}
