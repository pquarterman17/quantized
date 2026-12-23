// Drop lines (gap audit 3, N6): a dotted segment from each point to the X axis
// (down to the bottom edge of the plot area) and/or the Y axis (left to the
// left edge). The export counterpart is `calc/figure_marks.apply_drop_lines`
// (axis bottom / left after the limits are final) — the same edges.
//
// The sibling of `errorBarsPlugin`/`colorScatterPlugin` in uplotOverlays.ts
// (kept in its own module: that file is over the god-module ceiling and only
// ever shrinks). `drops` is keyed by uPlot data-column index (1-based).

import type uPlot from "uplot";

import { cleanDropLook, DROP_PATTERNS, dropKeeps, type DropLook } from "./symbolSanitize";
import type { DropLines, SeriesStyle } from "./seriesStyleTypes";
import { plotRatio } from "./plotRatio";

/** A series' resolved stroke: uPlot turns the configured string into a function once initialised. */
export function seriesStrokeColor(u: uPlot, col: number): string {
  const st = u.series[col]?.stroke as unknown;
  const c = typeof st === "function" ? (st as (u: uPlot, i: number) => unknown)(u, col) : st;
  return typeof c === "string" ? c : "#888";
}

/** Draw each series' drop lines behind nothing in particular: uPlot's `draw`
 *  hook runs after the series, so these sit over the line — thin and dotted. */
export function dropLinesPlugin(drops: Map<number, DropLines>, looks?: ReadonlyMap<number, DropLook>): uPlot.Plugin {
  return {
    hooks: {
      draw: (u: uPlot) => {
        if (drops.size === 0) return;
        const { ctx } = u;
        const dpr = plotRatio(u);
        const { left, top, width, height } = u.bbox;
        const xs = u.data[0];
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.lineWidth = dpr;
        for (const [col, mode] of drops) {
          const ys = u.data[col];
          if (!ys || u.series[col]?.show === false) continue;
          const look = looks?.get(col); // wave 53: a look; none = today's thin dotted line (same calls as before)
          const dpr = plotRatio(u);
          ctx.strokeStyle = look?.color ?? seriesStrokeColor(u, col);
          if (look) {
            ctx.lineWidth = look.width ? look.width * dpr : dpr;
            ctx.setLineDash(look.dash ? DROP_PATTERNS[look.dash].map((p) => p * dpr) : [3 * dpr, 3 * dpr]);
          }
          const scaleKey = u.series[col]?.scale ?? "y";
          ctx.beginPath();
          for (let i = 0; i < xs.length; i++) {
            const x = xs[i];
            const y = ys[i];
            if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y) || !dropKeeps(i, look?.every)) continue;
            const px = u.valToPos(x, "x", true);
            const py = u.valToPos(y, scaleKey, true);
            if (mode === "x" || mode === "both") {
              ctx.moveTo(px, py);
              ctx.lineTo(px, top + height);
            }
            if (mode === "y" || mode === "both") {
              ctx.moveTo(px, py);
              ctx.lineTo(left, py);
            }
          }
          ctx.stroke();
          if (look) { ctx.lineWidth = dpr; ctx.setLineDash([3 * dpr, 3 * dpr]); } // the next curve starts from today's pen
        }
        ctx.restore();
      },
    },
  };
}

/** The plugin list for `buildOpts`: one `dropLinesPlugin` over every display
 *  series whose style asks for drop lines (`styles[i]` is display series i,
 *  uPlot column i + 1), or none. */
export function dropLinePlugins(styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin[] {
  const drops = new Map<number, DropLines>();
  const looks = new Map<number, DropLook>();
  styles?.forEach((st, i) => {
    if (!st?.dropLines || st.bars === "horizontal") return; // a turned plot: not drawn (the export warns)
    drops.set(i + 1, st.dropLines);
    const look = cleanDropLook(st);
    if (look) looks.set(i + 1, look);
  });
  return drops.size > 0 ? [dropLinesPlugin(drops, looks)] : [];
}
