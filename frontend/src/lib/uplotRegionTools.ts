// Region-analysis tool-dock gestures (the ∫ Integrate + ∩ Peak/FWHM tools): drag
// an x-range over the first visible series; on release commit a result the store
// keeps drawn as a chip until cleared / dataset change. Live drag state is held
// plugin-locally in DATA coords (canvas redraw only); committed results re-derive
// pixels each draw, so they stay pinned across zoom/pan. The pure math lives in
// lib/integrate (trapz) + lib/peakwidth (fwhm) — unit-tested, no uPlot runtime.

import { plotRatio } from "./plotRatio";
import type uPlot from "uplot";

import { setActiveGestureCancel } from "./gestureCancel";
import { readAff } from "./hostedOwnY";
import { toolMap, trapz, trueColumn } from "./integrate";
import type { PlotPayload } from "./plotdata";
import { buildDecimatedData } from "./plotDecimateRows";
import { resolvePeakDirection } from "./peakDirection";
import { fwhm, type FwhmResult } from "./peakwidth";
import { pointerVal } from "./uplotPointerPx";
import { ownerDoc } from "./ownDocument";

/** Index of the first *visible* y data column (skips legend-hidden series), or 0
 *  if the plot has no series. The integrate/FWHM tools operate on this series —
 *  the topmost plotted trace, matching the "first visible" rule in the handoff. */
function firstVisibleCol(u: uPlot): number {
  for (let s = 1; s < u.series.length; s++) {
    if (u.series[s]?.show !== false) return s;
  }
  return u.series.length > 1 ? 1 : 0;
}

type Drawn = Pick<PlotPayload, "series" | "yShift" | "xAff" | "blockRows" | "xStep"> & { data?: PlotPayload["data"] };

/** The rows a result is computed from: the payload's own, never `u.data`, whose values <= 0 are blanked on a log axis. */
const rowsOf = (u: uPlot, drawn?: Drawn) => (drawn?.data ?? u.data) as never;

/** Drawn column `col` in the data's own values (lift / offset / factor / decade offset / per-curve X map undone, lib/curveStage.ts),
 *  with the maps that put a data value back on screen. */
function trueCurve(data: readonly (readonly (number | null | undefined)[])[], col: number, drawn?: Drawn) {
  const meta = drawn?.series[col - 1];
  const a = toolMap(readAff(meta), meta?.decades);
  const src = meta?.selected ? col - (drawn?.series.length ?? 0) / 2 : col; // a selected-row mark takes its curve's lift
  const ys = trueColumn(data, col, a, drawn?.yShift, meta?.muted, src);
  const block = drawn?.blockRows ? Math.floor(Math.max(0, ys.findIndex((v) => v != null)) / drawn.blockRows) : 0;
  const [f, o] = drawn?.xAff?.[block] ?? [1, block * (drawn?.xStep ?? 0)]; // as the cursor read-out does
  const raw = data[0] as (number | null)[];
  const xs = f === 1 && o === 0 ? raw : raw.map((v) => (v == null ? v : (v - o) / f));
  const i = ys.findIndex((v) => v != null);
  const [k, c] = a ?? [1, i < 0 ? 0 : (data[col][i] as number) - (ys[i] as number)];
  return { xs, ys, x: (v: number) => (v - o) / f, sx: (v: number) => v * f + o, sy: (v: number) => v * k + c };
}

/** The area of drawn column `col` over the dragged band [x0, x1] (screen x), in the data's own values. */
function trueArea(data: readonly (readonly (number | null | undefined)[])[], col: number, x0: number, x1: number, drawn?: Drawn): number {
  const t = trueCurve(data, col, drawn);
  return trapz(t.xs, t.ys, t.x(x0), t.x(x1));
}

/**
 * Integrate (∫): drag an x-band over the first visible series; live-shade the
 * area under the trace down to the bottom axis plus a boundary line at each edge,
 * and on release report the trapezoidal integral over the band (interpolated at
 * the bounds — see lib/integrate.trapz). A committed `result` keeps the shaded
 * region drawn after release (re-derived from data coords each draw, so it stays
 * pinned across zoom/pan) until cleared or the dataset changes. The band is held
 * plugin-locally during the drag (canvas redraw only); per-drag listeners tear
 * down on release, like statsPlugin. A drag under ~6 px is treated as a click.
 */
export function integratePlugin(
  result: { xlo: number; xhi: number } | null,
  color: string,
  fill: string,
  opts?: {
    onIntegrate?: (r: { xlo: number; xhi: number; area: number }) => void;
    interactive?: boolean;
    /** The drawn payload: its waterfall lift and curve offsets/factors are taken back off before integrating. */
    drawn?: Drawn;
  },
): uPlot.Plugin {
  // Live band in DATA x-coords while dragging (null = not dragging).
  let band: { x0: number; x1: number } | null = null;
  // The shaded curve thinned to the plot's width, once per view: a path through 1,000,000 rows took a second per mouse step.
  let thin: { key: string; from: unknown; xs: (number | null)[]; ys: (number | null)[] } | null = null;
  const shadeRows = (u: uPlot, col: number) => {
    const { min, max } = u.scales.x;
    const key = `${min}|${max}|${u.bbox.width}|${col}`;
    if (thin?.key !== key || thin.from !== u.data) {
      const [xs, ys] = buildDecimatedData([u.data[0], u.data[col]] as never, min ?? -Infinity, max ?? Infinity, u.bbox.width);
      thin = { key, from: u.data, xs, ys };
    }
    return thin;
  };

  return {
    hooks: {
      ready:
        opts?.interactive && opts.onIntegrate
          ? (u: uPlot) => {
              const over = u.over;
              over.style.cursor = "crosshair";
              const onIntegrate = opts.onIntegrate!;
              over.addEventListener("mousedown", (e: MouseEvent) => {
                if (e.button !== 0) return;
                e.preventDefault();
                const rect = over.getBoundingClientRect();
                const x0 = pointerVal(u, rect, e, "x");
                band = { x0, x1: x0 };
                u.redraw();
                const onMove = (ev: MouseEvent) => {
                  band = { x0, x1: pointerVal(u, rect, ev, "x") };
                  u.redraw(false); // keep the series paths
                };
                const onUp = (ev: MouseEvent) => {
                  ownerDoc(u.over).removeEventListener("mousemove", onMove);
                  ownerDoc(u.over).removeEventListener("mouseup", onUp);
                  setActiveGestureCancel(null);
                  const x1 = pointerVal(u, rect, ev, "x");
                  band = null;
                  const dpx = Math.abs(
                    u.valToPos(x1, "x", true) - u.valToPos(x0, "x", true),
                  );
                  const col = firstVisibleCol(u);
                  if (!col || dpx < 6) {
                    u.redraw(); // a click, not a region
                    return;
                  }
                  onIntegrate({
                    xlo: Math.min(x0, x1),
                    xhi: Math.max(x0, x1),
                    area: trueArea(rowsOf(u, opts.drawn), col, x0, x1, opts.drawn),
                  });
                };
                ownerDoc(u.over).addEventListener("mousemove", onMove);
                ownerDoc(u.over).addEventListener("mouseup", onUp);
                // GUI_INTERACTION #9: Escape/right-click cancel — discard the
                // live band (no onIntegrate commit) and tear down like a
                // normal release.
                setActiveGestureCancel(() => {
                  ownerDoc(u.over).removeEventListener("mousemove", onMove);
                  ownerDoc(u.over).removeEventListener("mouseup", onUp);
                  band = null;
                  u.redraw();
                });
              });
            }
          : undefined,
      draw: (u: uPlot) => {
        const b = band ?? (result ? { x0: result.xlo, x1: result.xhi } : null);
        if (!b) return;
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const baseY = top + height;
        const lo = Math.min(b.x0, b.x1);
        const hi = Math.max(b.x0, b.x1);
        const col = firstVisibleCol(u);
        const { xs, ys } = col ? shadeRows(u, col) : { xs: [], ys: null };
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        // Filled area under the trace within [lo,hi] (polygon through in-range
        // samples, closed along the bottom axis). Illustrative — the reported
        // area comes from trapz, which interpolates the exact bounds.
        if (ys) {
          const scale = u.series[col]?.scale ?? "y";
          const pts: [number, number][] = [];
          for (let i = 0; i < xs.length; i++) {
            const xv = xs[i];
            const yv = ys[i];
            if (xv == null || yv == null || !Number.isFinite(xv) || !Number.isFinite(yv)) continue;
            if (xv < lo || xv > hi) continue;
            pts.push([u.valToPos(xv, "x", true), u.valToPos(yv, scale, true)]);
          }
          if (pts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(pts[0][0], baseY);
            for (const [px, py] of pts) ctx.lineTo(px, py);
            ctx.lineTo(pts[pts.length - 1][0], baseY);
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
          }
        }
        // Boundary verticals at the exact bounds.
        ctx.strokeStyle = color;
        ctx.lineWidth = plotRatio(u);
        ctx.globalAlpha = 0.8;
        for (const xv of [lo, hi]) {
          const px = u.valToPos(xv, "x", true);
          if (px < left || px > left + width) continue;
          ctx.beginPath();
          ctx.moveTo(px, top);
          ctx.lineTo(px, baseY);
          ctx.stroke();
        }
        ctx.restore();
      },
    },
  };
}

/**
 * Peak / FWHM (∩): drag an x-band; live-shade a faint full-height band, and on
 * release estimate the peak center + full-width-half-max within it (lib/peakwidth
 * .fwhm — the quick on-plot estimator). A committed `result` draws a dashed
 * center line (apex→axis), a solid half-max crossbar (x1→x2) with end caps, and
 * an apex dot; it re-derives pixels from data coords each draw so it stays pinned
 * across zoom/pan. Per-drag listeners tear down on release; a sub-6 px drag is a
 * click (no-op).
 */
export function fwhmPlugin(
  result: FwhmResult | null,
  color: string,
  bandColor: string,
  opts?: { onFwhm?: (r: FwhmResult) => void; interactive?: boolean; drawn?: Drawn; plotted?: readonly number[] },
): uPlot.Plugin {
  // Live band in DATA x-coords while dragging (null = not dragging).
  let band: { x0: number; x1: number } | null = null;

  return {
    hooks: {
      ready:
        opts?.interactive && opts.onFwhm
          ? (u: uPlot) => {
              const over = u.over;
              over.style.cursor = "crosshair";
              const onFwhm = opts.onFwhm!;
              over.addEventListener("mousedown", (e: MouseEvent) => {
                if (e.button !== 0) return;
                e.preventDefault();
                const rect = over.getBoundingClientRect();
                const x0 = pointerVal(u, rect, e, "x");
                band = { x0, x1: x0 };
                u.redraw();
                const onMove = (ev: MouseEvent) => {
                  band = { x0, x1: pointerVal(u, rect, ev, "x") };
                  u.redraw();
                };
                const onUp = (ev: MouseEvent) => {
                  ownerDoc(u.over).removeEventListener("mousemove", onMove);
                  ownerDoc(u.over).removeEventListener("mouseup", onUp);
                  setActiveGestureCancel(null);
                  const x1 = pointerVal(u, rect, ev, "x");
                  band = null;
                  const dpx = Math.abs(
                    u.valToPos(x1, "x", true) - u.valToPos(x0, "x", true),
                  );
                  const col = firstVisibleCol(u);
                  const t = col ? trueCurve(rowsOf(u, opts.drawn), col, opts.drawn) : null;
                  // the series' own name decides whether its band is a dip (a transmittance), as everywhere in Peaks
                  const dir = resolvePeakDirection("auto", { labels: [String(u.series[col]?.label ?? "")] }, 0).direction;
                  const r = t && dpx >= 6 ? fwhm(t.xs, t.ys as (number | null)[], t.x(x0), t.x(x1), dir) : null;
                  if (r) onFwhm({ ...r, curve: String(u.series[col]?.label ?? ""), col, channel: opts.plotted?.[col - 1] });
                  else u.redraw();
                };
                ownerDoc(u.over).addEventListener("mousemove", onMove);
                ownerDoc(u.over).addEventListener("mouseup", onUp);
                // GUI_INTERACTION #9: Escape/right-click cancel — discard the
                // live band (no onFwhm commit) and tear down like a normal
                // release.
                setActiveGestureCancel(() => {
                  ownerDoc(u.over).removeEventListener("mousemove", onMove);
                  ownerDoc(u.over).removeEventListener("mouseup", onUp);
                  band = null;
                  u.redraw();
                });
              });
            }
          : undefined,
      draw: (u: uPlot) => {
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const baseY = top + height;
        // Live candidate band while dragging.
        if (band) {
          const ax = u.valToPos(band.x0, "x", true);
          const bx = u.valToPos(band.x1, "x", true);
          const x = Math.min(ax, bx);
          const w = Math.abs(bx - ax);
          if (w >= 1) {
            ctx.save();
            ctx.fillStyle = bandColor;
            ctx.fillRect(x, top, w, height);
            ctx.restore();
          }
          return;
        }
        if (!result) return;
        // The curve it was measured on: its column while that still shows the same channel, else wherever the channel is now.
        const { channel, col: was } = result;
        const named = () => u.series.findIndex((s, i) => i > 0 && String(s.label ?? "") === result.curve);
        const col = channel == null ? (result.curve == null ? firstVisibleCol(u) : named())
          : was && opts?.plotted?.[was - 1] === channel ? was : (opts?.plotted?.indexOf(channel) ?? -1) + 1;
        if (col < 1 || !u.data[col]) return; // that curve is no longer plotted
        const scale = u.series[col]?.scale ?? "y";
        const t = trueCurve(rowsOf(u, opts?.drawn), col, opts?.drawn); // the result is in data values
        const cx = u.valToPos(t.sx(result.center), "x", true);
        const apexY = u.valToPos(t.sy(result.height), scale, true);
        const halfY = u.valToPos(t.sy(result.half), scale, true);
        const px1 = u.valToPos(t.sx(result.x1), "x", true);
        const px2 = u.valToPos(t.sx(result.x2), "x", true);
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1.5 * plotRatio(u);
        // Dashed center line: apex → bottom axis.
        ctx.setLineDash([5 * plotRatio(u), 4 * plotRatio(u)]);
        ctx.beginPath();
        ctx.moveTo(cx, apexY);
        ctx.lineTo(cx, baseY);
        ctx.stroke();
        ctx.setLineDash([]);
        // Solid half-max crossbar x1 → x2 with end caps.
        ctx.beginPath();
        ctx.moveTo(px1, halfY);
        ctx.lineTo(px2, halfY);
        ctx.moveTo(px1, halfY - 4 * plotRatio(u));
        ctx.lineTo(px1, halfY + 4 * plotRatio(u));
        ctx.moveTo(px2, halfY - 4 * plotRatio(u));
        ctx.lineTo(px2, halfY + 4 * plotRatio(u));
        ctx.stroke();
        // Apex dot.
        ctx.beginPath();
        ctx.arc(cx, apexY, 3 * plotRatio(u), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      },
    },
  };
}
