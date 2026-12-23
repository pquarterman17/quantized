// The canvas half of `lib/waterfallFill.ts`: a uPlot plugin that makes uPlot's own series painting come out back to front. uPlot paints series
// in index order (a later curve over an earlier one); the first curve must end up in front. After the axes are drawn the plugin switches the
// canvas to `destination-over`, so everything painted next lands BEHIND what is already there; uPlot then paints series 1, 2, 3 ... with its own
// path builders and after each one the plugin fills that curve down to the bottom of the plot in the plot's background. Series 1's fill hides
// series 2 and so on: the stacking, from the top, is line 1, fill 1, line 2, fill 2 ... The composite mode goes back to `source-over` right
// after the last shown series, before any other plugin paints. The grid, painted before the series, therefore stays in FRONT of the curves
// and fills (the export draws its grid above its artists too). Nothing here paints a curve: only the fills.

import type uPlot from "uplot";

import { curveFillRefusal, fillHasStack, offsetsRise } from "./waterfallFill";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";

const TRANSPARENT = /^(transparent|rgba?\([^)]*[,/ ]\s*0(\.0+)?\s*\))$/i;

/** The plot's own background: the first opaque background at or above the chart's root (a window can pin its plot light or dark), else the
 *  app theme's plot background. Read here, not through `uplotOpts`, which this lazy chunk must not import. */
function plotBackground(u: uPlot): string {
  let el: HTMLElement | null = (u as { root?: HTMLElement }).root ?? null;
  for (let hop = 0; el && hop < 8; hop++, el = el.parentElement) {
    const bg = getComputedStyle(el).backgroundColor;
    if (bg && !TRANSPARENT.test(bg.trim())) return bg;
  }
  return document.documentElement.dataset.theme === "light" ? "#f7f7fa" : "#13131a";
}

const num = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The plugin, or null when the view is not a waterfall / stack or a curve cannot be drawn in this order. */
export function waterfallFillPlugin(payload: Pick<PlotPayload, "series" | "yShift">, styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin | null {
  const shifted = (payload.yShift ?? []).some((v) => v !== 0) || payload.series.some((s) => s.aff);
  const stack = shifted || fillHasStack({ waterfall: 0, waterfallDx: 0, seriesStyles: { ...styles } });
  if (!stack || (styles ?? []).some((s, i) => !payload.series[i]?.overlay && curveFillRefusal(s))) return null;
  // The curves of the stack are the first series; what follows (excluded-row ghosts, a fit or baseline, a selection mark) is not part of it and
  // is painted ABOVE every fill, normally, so a fit stays visible on its own curve and a selected curve keeps its fill.
  const companion = payload.series.findIndex((s) => s.overlay || s.muted || s.selected || s.band !== undefined);
  const base = companion < 0 ? payload.series.length : companion;
  if (!offsetsRise((styles ?? []).slice(0, base).map((s) => s?.yOffset))) return null; // the first curve is the front one: it must be the lowest
  const keyOf = (i: number): string => `${payload.yShift?.[i] ?? 0}|${payload.series[i - 1]?.aff?.join() ?? ""}`; // the height a curve is drawn at
  const last = (u: uPlot): number => u.series.reduce((m, s, i) => (i > 0 && i <= base && s.show ? i : m), 0);
  return {
    hooks: {
      drawAxes: (u: uPlot) => {
        if (last(u) > 0) u.ctx.globalCompositeOperation = "destination-over";
      },
      drawSeries: (u: uPlot, si: number) => {
        // Curves at one height (the cross sections of one measurement) are not stacked on each other: their fills are all painted after the last
        // of them, so a fill never hides a curve of its own measurement.
        const same = (k: number): boolean => keyOf(k) === keyOf(si);
        if (si <= base && !u.series.some((s, k) => k > si && k <= base && s.show && same(k))) for (let k = 1; k <= si; k++) if (same(k)) fillUnder(u, k);
        if (si === last(u)) u.ctx.globalCompositeOperation = "source-over";
      },
    },
  };
  function fillUnder(u: uPlot, si: number): void {
    const { ctx } = u;
    const s = u.series[si];
    const xs = u.data[0] as ArrayLike<number | null>;
    const own = u.data[si] as ArrayLike<number | null | undefined>;
    // A greyed excluded row is a hole in the curve, not in the stack: its value (the ghost column) fills like the rest.
    const ghost = payload.series[base + si - 1]?.muted ? (u.data[base + si] as ArrayLike<number | null | undefined> | undefined) : undefined;
    const ys = ghost ? Array.from(own, (v, i) => v ?? ghost[i] ?? v) : own;
    if (s?.show && ys && si <= base) {
      const bottom = u.bbox.top + u.bbox.height;
      const sx = u.series[0].scale ?? "x", sy = s.scale ?? "y";
      ctx.save();
      ctx.beginPath();
      ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height);
      ctx.clip();
      ctx.fillStyle = plotBackground(u);
      // Linear scales map by arithmetic (valToPos does the same with a lookup per call: 600,000 calls on 60 curves of 10,000 points).
      const at = (v: number, scale: string, horizontal: boolean): number => {
        const sc = u.scales[scale];
        if (Number(sc.distr) !== 1 || sc.min == null || sc.max == null || sc.max === sc.min) return u.valToPos(v, scale, true);
        const f0 = (v - sc.min) / (sc.max - sc.min), f = Number(sc.dir) === -1 ? 1 - f0 : f0;
        return horizontal ? u.bbox.left + f * u.bbox.width : u.bbox.top + (1 - f) * u.bbox.height;
      };
      let run: [number, number][] = [];
      const flush = () => {
        if (run.length > 1) {
          ctx.beginPath();
          ctx.moveTo(run[0][0], bottom);
          for (const [px, py] of run) ctx.lineTo(px, py);
          ctx.lineTo(run[run.length - 1][0], bottom);
          ctx.closePath();
          ctx.fill();
        }
        run = [];
      };
      // An ascending x is walked over the visible rows only (one more each side, so the edge is exact); several points in one pixel
      // column keep the highest, so 10,000 points cost no more than the pixels they cover. Any other x walks every row.
      const sorted = Number((u.series[0] as { sorted?: unknown }).sorted) === 1;
      const [from, to] = sorted ? [Math.max(0, u.valToIdx(u.scales[sx].min ?? xs[0]!) - 1), Math.min(xs.length - 1, u.valToIdx(u.scales[sx].max ?? xs[xs.length - 1]!) + 1)] : [0, xs.length - 1];
      for (let i = from; i <= to; i++) {
        const x = xs[i], y = ys[i];
        if (num(x) && num(y)) {
          const pt: [number, number] = [at(x, sx, true), at(y, sy, false)];
          const prev = run[run.length - 1];
          if (sorted && prev && Math.round(prev[0]) === Math.round(pt[0])) prev[1] = Math.min(prev[1], pt[1]);
          else run.push(pt);
        } else if (y === null) flush(); // a missing value breaks the curve: it breaks the fill
      }
      flush();
      ctx.restore();
    }
  }
}
