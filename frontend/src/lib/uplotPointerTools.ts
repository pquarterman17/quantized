// The tool-dock plugins that only run while their tool is picked: drag-to-pan,
// the two-point measure ruler, region statistics and the data-cursor readout.
// Moved verbatim out of lib/uplotTools.ts (bundle diet slice 27,
// plans/BUNDLE_HEADROOM.md), which keeps wheel zoom, the view bounds and the
// view history that every plot uses. A LAZY chunk: `lib/uplotToolPlugins.ts`
// gathers this module with lib/uplotRegionTools.ts, and `buildOpts` reads it
// through `toolPlugins()` (lib/axisExtrasHook.ts). The plot stage loads it
// once mounted, so a first tool pick normally finds it ready; a plot built
// before it lands rebuilds once it does (Stage/useLazyPlotParts.ts).

import { plotRatio } from "./plotRatio";
import type uPlot from "uplot";

import { setActiveGestureCancel } from "./gestureCancel";
import { computeMeasurement, type Measurement } from "./measure";
import { readAff } from "./hostedOwnY";
import { nearestIndex } from "./plotHitTest";
import type { PlotPayload } from "./plotdata";
import { toolMap, trueColumn, unscaledLabel } from "./integrate";
import { computeRegionStats, type RegionStats } from "./regionStats";
import { restoreRestingCursor } from "./restingPointer";
import { pointerVal, scaleVertical } from "./uplotPointerPx";
import { shown, stackBase } from "./uplotStack";
import { setScalesPx, type Readout, type ReadoutRow } from "./uplotTools";
import { ownerDoc } from "./ownDocument";

/** Above this many rows the region statistics are computed on release only. */
export const LIVE_STATS_MAX_ROWS = 20_000;

/**
 * Drag-to-pan: every scale follows the pointer by its pixel delta
 * (`setScalesPx`), so a log axis pans by decades and never reaches zero.
 * Document-level move/up listeners are bound per drag and torn down on
 * release, so destroyed plots leave nothing behind.
 */
export function panPlugin(): uPlot.Plugin {
  return {
    hooks: {
      ready: (u: uPlot) => {
        const over = u.over;
        over.style.cursor = "grab";
        over.addEventListener("mousedown", (e: MouseEvent) => {
          if (e.button !== 0) return;
          e.preventDefault();
          over.style.cursor = "grabbing";
          let lastX = e.clientX;
          let lastY = e.clientY;
          const start = Object.entries(u.scales).map(([k, s]) => [k, s.min ?? 0, s.max ?? 1] as const);
          const onMove = (ev: MouseEvent) => {
            const dx = ev.clientX - lastX;
            const dy = ev.clientY - lastY;
            lastX = ev.clientX;
            lastY = ev.clientY;
            setScalesPx(u, (k, s) => {
              const d = scaleVertical(u, k) ? dy : dx; // X runs up the side on a turned plot
              return [u.valToPos(s.min ?? 0, k) - d, u.valToPos(s.max ?? 1, k) - d];
            });
          };
          const onUp = () => {
            over.style.cursor = "grab";
            ownerDoc(u.over).removeEventListener("mousemove", onMove);
            ownerDoc(u.over).removeEventListener("mouseup", onUp);
            setActiveGestureCancel(null);
          };
          ownerDoc(u.over).addEventListener("mousemove", onMove);
          ownerDoc(u.over).addEventListener("mouseup", onUp);
          // GUI_INTERACTION #9: Escape/right-click cancel — tear down like a
          // normal release, then restore the pan's starting scales (a pan has
          // no "committed result" to discard, just the view it moved).
          setActiveGestureCancel(() => {
            onUp();
            u.batch(() => start.forEach(([k, min, max]) => u.setScale(k, { min, max })));
          });
        });
      },
    },
  };
}

/**
 * Two-point measurement ruler: drag from A to B over the plot; reports Δx / Δy /
 * slope (in data units) and draws a dashed segment with endpoint dots. The
 * endpoints are kept in DATA coords so the ruler stays pinned to the data as the
 * view zooms/pans (pixels are re-derived each draw via valToPos). Per-drag
 * move/up listeners are torn down on release, mirroring panPlugin.
 */
export function measurePlugin(
  onMeasure: (m: Measurement | null) => void,
  color: string,
): uPlot.Plugin {
  // Live segment in DATA coordinates (null = nothing measured yet).
  let seg: Measurement | null = null;

  return {
    hooks: {
      ready: (u: uPlot) => {
        const over = u.over;
        over.style.cursor = "crosshair";
        over.addEventListener("mousedown", (e: MouseEvent) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const rect = over.getBoundingClientRect();
          const x0 = pointerVal(u, rect, e, "x");
          const y0 = pointerVal(u, rect, e, "y");
          seg = computeMeasurement(x0, y0, x0, y0);
          onMeasure(seg);
          u.redraw();

          const onMove = (ev: MouseEvent) => {
            const x1 = pointerVal(u, rect, ev, "x");
            const y1 = pointerVal(u, rect, ev, "y");
            seg = computeMeasurement(x0, y0, x1, y1);
            onMeasure(seg);
            u.redraw();
          };
          const onUp = () => {
            ownerDoc(u.over).removeEventListener("mousemove", onMove);
            ownerDoc(u.over).removeEventListener("mouseup", onUp);
            setActiveGestureCancel(null);
          };
          ownerDoc(u.over).addEventListener("mousemove", onMove);
          ownerDoc(u.over).addEventListener("mouseup", onUp);
          // GUI_INTERACTION #9: Escape/right-click cancel — discard the live
          // segment (no onMeasure commit) and tear down like a normal release.
          setActiveGestureCancel(() => {
            ownerDoc(u.over).removeEventListener("mousemove", onMove);
            ownerDoc(u.over).removeEventListener("mouseup", onUp);
            seg = null;
            onMeasure(null);
            u.redraw();
          });
        });
      },
      draw: (u: uPlot) => {
        if (!seg) return;
        const ax = u.valToPos(seg.x0, "x", true);
        const ay = u.valToPos(seg.y0, "y", true);
        const bx = u.valToPos(seg.x1, "x", true);
        const by = u.valToPos(seg.y1, "y", true);
        const { ctx } = u;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1.5 * plotRatio(u);
        ctx.setLineDash([4 * plotRatio(u), 3 * plotRatio(u)]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const [px, py] of [
          [ax, ay],
          [bx, by],
        ]) {
          ctx.beginPath();
          ctx.arc(px, py, 3 * plotRatio(u), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },
    },
  };
}

/**
 * Region statistics: drag an x-band over the plot (crosshair cursor) and report
 * per-series summary stats (n / mean / std / median / min / max) over the points
 * whose x falls in the band — live during the drag. The band is held in DATA
 * x-coords so the shaded selection stays pinned across zoom/pan; pixels are
 * re-derived each draw. Per-drag listeners are torn down on release (like
 * measurePlugin). Stats use the series' own labels + visibility (legend-hidden
 * series are excluded).
 */
export function statsPlugin(
  onStats: (s: RegionStats | null) => void,
  color: string,
  series?: readonly { aff?: [number, number]; hosted?: [number, number, string]; muted?: boolean; selected?: boolean; decades?: number }[], // per-curve Y offsets (lib/curveOffsets.ts, logOffset.ts): the statistics are of the true values
  yShift?: readonly number[], // the waterfall lift, taken back off the same way
  rows?: uPlot.AlignedData, // the payload's own rows: u.data has its values <= 0 blanked on a log axis
): uPlot.Plugin {
  // Live band in DATA x-coords (null = nothing selected yet).
  let band: { x0: number; x1: number } | null = null;

  const recompute = (u: uPlot): void => {
    if (!band) {
      onStats(null);
      return;
    }
    const labels: string[] = [];
    const visible: boolean[] = [];
    for (let s = 1; s < u.series.length; s++) {
      const lbl = u.series[s]?.label;
      labels.push(typeof lbl === "string" ? unscaledLabel(lbl, series?.[s - 1]?.decades) : `series ${s}`);
      visible.push(u.series[s]?.show !== false);
    }
    const raw = (rows ?? u.data) as unknown as (number | null)[][];
    const data = raw.map((col, s) => {
      if (s === 0) return col;
      const meta = series?.[s - 1];
      const src = meta?.selected ? s - (series?.length ?? 0) / 2 : s; // highlightSelectedPayload appends one mark per curve
      return trueColumn(raw, s, toolMap(readAff(meta), meta?.decades), yShift, meta?.muted, src) as (number | null)[];
    });
    onStats(computeRegionStats(data, labels, band.x0, band.x1, visible));
  };

  return {
    hooks: {
      ready: (u: uPlot) => {
        const over = u.over;
        over.style.cursor = "crosshair";
        over.addEventListener("mousedown", (e: MouseEvent) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const rect = over.getBoundingClientRect();
          const x0 = pointerVal(u, rect, e, "x");
          band = { x0, x1: x0 };
          // The statistics read every row (a loop and a sort per curve): too
          // slow for each mouse move on a long record, so there they are
          // computed once, on release, and the drag only moves the band.
          const live = (u.data[0]?.length ?? 0) <= LIVE_STATS_MAX_ROWS;
          if (live) recompute(u);
          else onStats(null);
          u.redraw();
          const onMove = (ev: MouseEvent) => {
            band = { x0, x1: pointerVal(u, rect, ev, "x") };
            if (live) {
              recompute(u);
              u.redraw();
            } else u.redraw(false); // keep the series paths
          };
          const onUp = () => {
            if (!live) recompute(u);
            ownerDoc(u.over).removeEventListener("mousemove", onMove);
            ownerDoc(u.over).removeEventListener("mouseup", onUp);
            setActiveGestureCancel(null);
          };
          ownerDoc(u.over).addEventListener("mousemove", onMove);
          ownerDoc(u.over).addEventListener("mouseup", onUp);
          // GUI_INTERACTION #9: Escape/right-click cancel — discard the live
          // band (no onStats commit) and tear down like a normal release.
          setActiveGestureCancel(() => {
            ownerDoc(u.over).removeEventListener("mousemove", onMove);
            ownerDoc(u.over).removeEventListener("mouseup", onUp);
            band = null;
            recompute(u);
            u.redraw();
          });
        });
      },
      draw: (u: uPlot) => {
        if (!band) return;
        const { ctx } = u;
        const { top, height } = u.bbox;
        const ax = u.valToPos(band.x0, "x", true);
        const bx = u.valToPos(band.x1, "x", true);
        const x = Math.min(ax, bx);
        const w = Math.abs(bx - ax);
        if (w < 1) return;
        ctx.save();
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x, top, w, height);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = plotRatio(u);
        ctx.setLineDash([4 * plotRatio(u), 3 * plotRatio(u)]);
        ctx.beginPath();
        ctx.moveTo(ax, top);
        ctx.lineTo(ax, top + height);
        ctx.moveTo(bx, top);
        ctx.lineTo(bx, top + height);
        ctx.stroke();
        ctx.restore();
      },
    },
  };
}

/** A gapped (wide, decimated) series holds `undefined` filler between its real
 *  entries: the value at `idx`, else the nearest real entry (ties go left).
 *  A real `null` (a genuine missing value) is returned as is, so the readout
 *  shows nothing there and never reaches across a gap. */
function nearestValue(col: ArrayLike<number | null | undefined> | undefined, idx: number): number | null {
  const v = col?.[idx];
  if (!col || v !== undefined) return v ?? null;
  for (let d = 1; d < col.length; d++) {
    for (const i of [idx - d, idx + d]) {
      if (i >= 0 && i < col.length && col[i] !== undefined) return col[i] ?? null;
    }
  }
  return null;
}

/** The cursor MARKERS of a plot whose x is in no order (a loop, a stick plot), in every tool: uPlot finds the row under
 *  the cursor by a binary search, which names a wrong one there, or a point outside the axis. The nearest row WITH an x,
 *  by a scan; uPlot asks once per series on each move, so the scan is kept for the x it was made at. */
export function unsortedCursorPlugin(): uPlot.Plugin {
  return {
    hooks: {
      init: (u: uPlot) => {
        const own = u.cursor.dataIdx;
        if (!own) return;
        let xs: unknown;
        let at: number;
        let row: number | null;
        u.cursor.dataIdx = (self, si, ci, vx) => {
          if (xs !== self.data[0] || at !== vx) row = nearestIndex((xs = self.data[0]) as number[], (at = vx));
          return own(self, si, row ?? ci, vx);
        };
      },
    },
  };
}

/** Report every visible series' value at the nearest-x cursor index (or null when
 *  off-plot / no visible series have a value there). The cursor index is shared
 *  across the aligned data, so one lookup per column gives a full readout.
 *  `shift` (a waterfall's per-column stagger) and the X offset (block b of
 *  `blockRows` rows slid by b·`xStep`) are taken back off: the readout states
 *  the data, not where the display moved it. `stacks[s]` lists the data columns
 *  a stacked series `s` sits on (`uplotStack.readoutStacks`): its row then also
 *  carries the running `total`. */
/** `v` as the axis on scale `key` writes a tick (the column's pattern, else the automatic date or clock text, to the second), or
 *  undefined when that axis is not a date or time axis. The cursor shows dates, not seconds since 1970. */
export function timeText(u: uPlot, key: string, v: number): string | undefined {
  const i = (u.axes ?? []).findIndex((a) => a.scale === key);
  const ax = u.axes?.[i];
  return (u.scales?.[key]?.time || (ax?.values as { text?: boolean } | undefined)?.text) && typeof ax?.values === "function" ? String(ax.values(u, [v], i, 0, 1)[0]) : undefined;
}

export function readoutPlugin(
  onReadout: (r: Readout | null) => void,
  shift?: number[],
  blockRows?: number,
  xStep?: number,
  stacks?: readonly (readonly number[])[],
  disp?: Pick<PlotPayload, "series" | "xAff" | "xTop">, // per-curve offsets and factors (lib/curveOffsets.ts), taken back off like the waterfall's
): uPlot.Plugin {
  return {
    hooks: {
      ready: restoreRestingCursor, // a rebuild under a resting pointer keeps the readout
      setCursor: (u: uPlot) => {
        // uPlot's cursor index is a binary search over x. It is wrong when x is in no order (`series[0].sorted` 0: a
        // loop, a stick plot) and when x starts blank (a null reads as 0). Both take the nearest row WITH an x, by a
        // scan. Its index is still the source row.
        const lead = !Number.isFinite(u.data[0][0] ?? NaN);
        const scan = ((u.series[0].sorted as number | undefined) === 0 || lead) && u.cursor.left != null && u.cursor.left >= 0;
        const idx = scan ? nearestIndex(u.data[0] as number[], u.posToVal(u.cursor.left!, "x")) : u.cursor.idx;
        if (idx == null) {
          onReadout(null);
          return;
        }
        const x = u.data[0][idx];
        if (x == null) {
          onReadout(null);
          return;
        }
        const rows: ReadoutRow[] = [];
        for (let s = 1; s < u.data.length; s++) {
          if (u.series[s]?.show === false) continue; // skip hidden (legend) series
          const y = nearestValue(u.data[s], idx);
          if (y == null) continue;
          const lbl = u.series[s]?.label;
          const a = readAff(disp?.series[s - 1]);
          const own = a ? (y - a[1]) / a[0] : y - (shift?.[s] ?? 0);
          const below = stacks?.[s] && shown(u, stacks[s]);
          const text = timeText(u, u.series[s]?.scale ?? "y", own);
          rows.push({
            label: typeof lbl === "string" ? lbl : "",
            y: own,
            ...(disp?.series[s - 1]?.hosted ? { axis: disp.series[s - 1]!.hosted![2] || "its own Y" } : {}), // F-1220: a hosted layer's value, in its own axis
            ...(text ? { text } : {}),
            ...(below?.length ? { total: own + stackBase(u.data as never, below, idx) } : {}),
          });
        }
        if (rows.length === 0) {
          onReadout(null);
          return;
        }
        const xText = timeText(u, "x", x);
        const xa = blockRows ? disp?.xAff?.[Math.floor(idx / blockRows)] : undefined;
        onReadout({ x: xa ? (x - xa[1]) / xa[0] : blockRows && xStep ? x - Math.floor(idx / blockRows) * xStep : x, ...(xText ? { xText } : {}), ...(blockRows && disp?.xTop?.[Math.floor(idx / blockRows)] ? { onTop: true } : {}), ...(u.scales?.x?.min != null && u.scales.x.max != null ? { xRange: [u.scales.x.min, u.scales.x.max] as [number, number] } : {}), rows, idx });
      },
    },
  };
}
