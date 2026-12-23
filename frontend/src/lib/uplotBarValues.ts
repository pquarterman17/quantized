// The value on a bar, on the canvas (wave 52). `uplotBarKinds` records the bars it drew (`qzBars`: where each stands along its value axis and
// across it, and the number to write) and `applyKinds` the label (`qzValue`) on the series; this plugin writes them after the series are
// drawn. Rules of text and placement: `lib/barValues.ts`; the export is `calc/figure_bar_values.py`. Lazy (the marks chunk).

import type uPlot from "uplot";

import { GAP_PT, alignment, cleanBarValue, formatValue, labelExtent, placeLabel, type BarValueSpec } from "./barValues";
import type { SeriesStyle } from "./seriesStyleTypes";
import { figureFont } from "./figureFont";
import { drawOriginValues } from "./uplotBarValueOrigin";
import { plotRatio } from "./plotRatio";

/** One drawn bar, in canvas pixels: its centre across the value axis, its width, and where it starts and ends along it. */
export interface DrawnBar { across: number; width: number; from: number; to: number; value: number }
export type ValueSeries = uPlot.Series & { qzBars?: DrawnBar[]; qzValue?: BarValueSpec & { ink: string } };

const PT = 96 / 72;

export function barValuePlugins(styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin[] {
  if (!styles?.some((s) => cleanBarValue(s))) return [];
  return [{
    hooks: {
      draw: (u: uPlot) => {
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const k = plotRatio(u);
        const px = (pt: number) => pt * PT * k; // points to canvas pixels
        const turned = u.scales?.x?.ori === 1;
        ctx.save();
        ctx.beginPath();
        ctx.rect(left - px(40), top - px(40), width + px(80), height + px(80)); // a label may stand just outside the plot
        ctx.clip();
        for (let i = 1; i < u.series.length; i++) {
          const s = u.series[i] as ValueSeries;
          if (!s.qzBars || !s.qzValue || s.show === false || s.qzValue.origin) continue;
          const v = s.qzValue;
          ctx.fillStyle = v.ink;
          ctx.font = figureFont(px(v.size));
          for (const b of s.qzBars) {
            const text = formatValue(b.value, v.fmt, v.digits, v.percent);
            const dir = Math.sign(b.to - b.from) || 1; // in canvas pixels
            const { along, across } = labelExtent(text, v.size, v.turn, !turned);
            const edge = turned ? (dir > 0 ? left + width : left) : dir > 0 ? top + height : top;
            const place = placeLabel(v.position, Math.abs(b.to - b.from) / px(1), b.width / px(1), Math.abs(edge - b.to) / px(1), along, across);
            if (!place) continue;
            const g = px(GAP_PT);
            const [at, away] = place === "outside" ? [b.to + dir * g, dir] : place === "inside" ? [b.to - dir * g, -dir] : place === "foot" ? [b.from + dir * g, dir] : [(b.from + b.to) / 2, 0];
            const visual = turned ? away : -away; // up and right are +1, as the export's
            const [ha, va] = alignment(visual, !turned, v.turn);
            ctx.save();
            ctx.translate(turned ? at : b.across, turned ? b.across : at);
            if (v.turn) ctx.rotate(-Math.PI / 2);
            ctx.textAlign = ha;
            ctx.textBaseline = va;
            ctx.fillText(text, 0, 0);
            ctx.restore();
          }
        }
        ctx.restore();
        const origin = (u.series as ValueSeries[]).filter((s) => s.show !== false && s.qzBars && s.qzValue?.origin);
        if (origin.length) drawOriginValues(u, origin, turned, k); // an imported Origin look (F-1270): one no-collision rule over all its series
      },
    },
  }];
}
