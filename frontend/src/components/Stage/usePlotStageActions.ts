// The plot toolbar's "whole plot" actions — reset view, smart auto-scale,
// save-as-PNG, copy-data (TSV), and snapshot-to-clipboard — plus the two
// PlotViewport drag-gesture callbacks (onRegionSelect/onRangeSelect, added
// 2026-07-18 to free PlotStage headroom). Split out of PlotStage.tsx
// (component-ceiling ratchet, PROJECT_ORGANIZATION_PLAN #7): these are all
// self-contained callbacks over the live uPlot instance + the currently
// displayed payload, not state PlotStage itself needs to react to, so they
// extract cleanly with no behavior change.

import { useEffect, useRef, type RefObject } from "react";
import type uPlot from "uplot";

import { listenEachDocument } from "../../lib/focusedDoc";
import { copyImage } from "../../lib/clipboard";
import { xExtent } from "../../lib/plotDecimate";
import { clampPlottedRange, rowsInXRange, type PlotPayload, type PlotSeriesSpec } from "../../lib/plotdata";
import { clipboardSvgSupported } from "../../lib/clipboard";
import { withYRange } from "../../lib/regionSelect";
// Bundle: `copyFigureCommand` (and the whole `figureSpec` transport builder
// behind it) is click-only — loaded via dynamic import in `copyFigure`/
// `copyFigureSvg` below, keeping it off the eager pre-paint path. The command
// itself already awaits a server render before writing to the clipboard, so
// the extra module-load await changes nothing about gesture context.
import { exportPlotPng, plotPngBlob } from "../../lib/plotExport";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import type { SliceBox } from "../../lib/plotSlice";
import type { Dataset } from "../../lib/types";
import { waterfallSourceRows } from "../../lib/waterfallOffset";
import { viewBounds } from "../../lib/uplotTools";
import { toast } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import { EXTENSION } from "../../lib/nameTail";

// resetView/smartScale/savePng/copyData/copyFigure/snapshot — the fields the
// "actions" bag threaded through to PlotStageMenus/PlotStageOverlays as a
// single prop. Kept to exactly these 6 keys (not the drag-gesture callbacks
// below) since both callers build the bag as an object LITERAL, and
// PlotStageActions is their prop's structural type. copyFigure joined for
// MAIN #35 (publication copy); snapshot stays as the screen grab.
/** The cursors the on-plot object plugins set while hovering an annotation /
 *  shape (move, resize handle) or a reference line (resize). */
const OBJECT_CURSORS: ReadonlySet<string> = new Set(["move", "nwse-resize", "ew-resize", "ns-resize"]);

export interface PlotStageActions {
  resetView: () => void;
  smartScale: () => void;
  savePng: () => void;
  copyData: () => void;
  /** "Export data…": the curves on the graph as a CSV or TSV file. */
  saveData?: (fmt: "csv" | "tsv") => Promise<void>;
  copyFigure: () => void;
  copyFigureSvg?: () => void;
  snapshot: () => void;
}

/** [min, max] across every plotted y series on the region box's own axis —
 *  `cols[0]` (x) is always skipped, and `cols[s]` aligns with `series[s-1]`,
 *  one x column ahead. Mirrors `uplotOpts`'s `regionYScale` EXACTLY (same
 *  rule, same series) so the read-back and the clamp never disagree: any
 *  secondary-axis (`axis:1`) series — a dy/dx differentiate overlay, or a
 *  dual-Y channel the user toggled to Y2 — is skipped whenever at least one
 *  PRIMARY series is plotted (its differently-calibrated range must never
 *  leak into the primary clamp); only when EVERY plotted series is on the
 *  secondary axis does the clamp fall back to ITS extent instead of skipping
 *  the clamp altogether (round-2 finding 1 — a lone Y2-toggled series is
 *  still a real, deliberately-fit series, not one with no extent at all).
 *  Via plotDecimate's already-eager `xExtent` reused per series (same
 *  "finite [min,max] of one array" shape). */
function plottedYExtent(cols: (number | null)[][], series: PlotSeriesSpec[]): [number, number] | null {
  const hasPrimary = series.some((s) => (s.axis ?? 0) !== 1);
  let lo = Infinity, hi = -Infinity;
  for (let s = 1; s < cols.length; s++) {
    const isSecondary = (series[s - 1]?.axis ?? 0) === 1;
    if (hasPrimary ? isSecondary : !isSecondary) continue;
    const e = xExtent(cols[s]);
    if (e) { lo = Math.min(lo, e[0]); hi = Math.max(hi, e[1]); }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** Build the toolbar/context-menu action callbacks for the active plot, plus
 *  the two PlotViewport drag-gesture callbacks (onRegionSelect/onRangeSelect)
 *  — a separate return shape, not folded into PlotStageActions, since
 *  PlotStage passes those two straight to PlotViewport as their own props,
 *  never through the "actions" bag. */
export function usePlotStageActions(
  plotRef: RefObject<uPlot | null>,
  displayPayload: PlotPayload | null,
  active: Dataset | null | undefined,
  onRowsSelected?: (rows: number[]) => void,
  plotted: readonly number[] = [],
): PlotStageActions & {
  onRegionSelect: (x0: number, x1: number, y0?: number, y1?: number) => void;
  onRangeSelect: (x0: number, x1: number, y?: [number, number], y2?: [number, number]) => void;
  onLasso: (u: uPlot, poly: [number, number][], unmask: boolean) => void;
  onPick: (u: uPlot, at: [number, number]) => void;
  onLimCrossed: (axis: "x" | "y", why?: "log") => void;
} {
  // The canvas' payload as of NOW: the data "Copy data" waits for after it
  // swaps a display fit / lean baseline for the full curve.
  const latestPayload = useRef(displayPayload);
  useEffect(() => {
    latestPayload.current = displayPayload;
  });

  function resetView() {
    if (plotRef.current && displayPayload) {
      const u = plotRef.current;
      const before = viewBounds(u);
      plotRef.current.setData(displayPayload.data, true); // resetScales = re-fit
      useApp.getState().recordView(before, viewBounds(u, true));
    }
  }

  // Smart auto-scale (store/smartScale.ts, loaded on demand).
  function smartScale() {
    const data = displayPayload?.data;
    if (data) void runLazy("Loading…", () => import("../../store/smartScale")).then((m) => m.smartScale(data as (number | null)[][]), onLoadFailure);
  }

  function savePng() {
    if (!plotRef.current) return;
    const stem = active?.name.replace(EXTENSION, "") ?? "plot";
    exportPlotPng(plotRef.current, `${stem}.png`);
  }

  // Copy exactly what's plotted (x + series, honoring x-channel / waterfall /
  // overlays) as TSV — paste straight into Origin / Excel / a notebook.
  function copyData() {
    if (!displayPayload) return;
    // The whole copy is click-only code (lib/copyPlotData): it fetches a display
    // fit / lean baseline in full first, and reports its own status.
    void runLazy("Preparing the graph data…", () => import("../../lib/copyPlotData")).then(
      (m) => m.copyPlotData(displayPayload, () => latestPayload.current),
      onLoadFailure,
    );
  }

  function saveData(fmt: "csv" | "tsv"): Promise<void> {
    const payload = displayPayload;
    if (!payload) return Promise.resolve(useApp.getState().setStatus("no curves to export"));
    const stem = active?.name.replace(EXTENSION, "") ?? "plot";
    return runLazy("Preparing the graph data…", () => import("../../lib/copyPlotData")).then(
      (m) => m.savePlotData(payload, () => latestPayload.current, `${stem}_curves.${fmt}`, fmt),
      onLoadFailure,
    );
  }

  // MAIN #35: the publication copy — renders through the SAME server-side
  // matplotlib path as "Export figure…" (one shared `buildFigureSpec`) so a
  // pasted figure matches an exported one on fonts, line widths, tick formats,
  // limits, legend placement and multi-panel layout. This is the default
  // "Copy figure"; `snapshot` below stays as the quick screen grab.
  function copyFigure() {
    // P3.4: runLazy gives the chunk load a busy entry and the standard toast.
    void runLazy("Loading figure copy…", () => import("../../lib/copyFigureCommand")).then((m) => m.runCopyFigureCommand(useApp.getState), onLoadFailure);
  }

  // MAIN #35: undefined where the browser won't take SVG, so the menu can
  // simply omit the entry rather than offer one that always fails.
  const copyFigureSvg = clipboardSvgSupported()
    ? () => void runLazy("Loading figure copy…", () => import("../../lib/copyFigureCommand")).then((m) => m.runCopyFigureSvgCommand(useApp.getState), onLoadFailure)
    : undefined;

  // Snapshot: copy exactly what's on screen to the clipboard as a PNG — a quick
  // raster grab for pasting into notes/chat (distinct from the TSV copy and the
  // server-rendered vector Figure export). Falls back to a toast where the async
  // clipboard image API is unavailable (Firefox / insecure context).
  function snapshot() {
    const u = plotRef.current;
    if (!u) return;
    void plotPngBlob(u).then(async (blob) => {
      if (!blob) {
        toast("snapshot failed", "danger");
        return;
      }
      const ok = await copyImage(blob);
      toast(ok ? "plot copied to clipboard" : "clipboard image unavailable", ok ? "ok" : "danger");
    });
  }

  // Baseline-workshop region pick (drag on the "region" tool): clamp x to the
  // plotted x-extent exactly as before. A genuine 2-D box drag (MATLAB
  // `onBGMouseUp` parity, GAP #96/#20) also carries y0/y1 — buildOpts only
  // supplies them once the drag's vertical span clears its own pixel
  // threshold, so an ordinary x-only drag arrives here with y0/y1 undefined
  // and `withYRange` leaves the pick x-only, byte-identical to before this
  // existed. Stash via setRegionPicked, then exit to "zoom".
  function onRegionSelect(x0: number, x1: number, y0?: number, y1?: number) {
    if (!displayPayload) return;
    const x = clampPlottedRange(displayPayload.data[0] as (number | null)[], x0, x1);
    if (!x) return;
    const yExtent = plottedYExtent(displayPayload.data as (number | null)[][], displayPayload.series);
    const picked = withYRange(x, y0, y1, yExtent ? { min: yExtent[0], max: yExtent[1] } : undefined);
    useApp.getState().setRegionPicked(picked);
    useApp.getState().setPlotTool("zoom");
  }

  // Plot-brush: a dragged x-band → row indices (original order) → worksheet
  // selection; a 2-D box (gap audit 3 N2) takes only the rows with a plotted
  // point inside it, ready for "Exclude selected points".
  // The drag's box in data coordinates, for the slicer's menu (the selection rebuilds the plot and wipes the painted box). Lazy: only the menu reads it.
  const remember = (box: SliceBox) => void runLazy("Selecting points…", () => import("../../lib/sliceBoxMemory")).then((m) => m.rememberSliceBox(box), onLoadFailure);
  function onRangeSelect(x0: number, x1: number, y?: [number, number], y2?: [number, number]) {
    if (!displayPayload) return;
    const payload = displayPayload;
    const select = (rows: number[]) => {
      if (onRowsSelected) onRowsSelected(rows);
      else useApp.getState().setRowSelection(rows);
    };
    // A full payload's x band: its rows are the dataset's (an X-offset
    // waterfall repeats each row once per x block: folded back).
    const reduced = payload.rowIds || payload.decimated || payload.window;
    if (!y && !y2 && !reduced) {
      select(waterfallSourceRows(payload, rowsInXRange(payload.data[0] as (number | null)[], x0, x1)));
      return remember({ x: [x0, x1] });
    }
    // A box, or a reduced (decimated / windowed) payload whose drawn rows must
    // be traced to dataset rows: on demand, refused rather than guessed.
    void runLazy("Selecting points…", () => import("../../lib/plotPointMask")).then((m) => {
      const r = m.pickRows(payload, plotted, active ?? null, useApp.getState().xKey, { x0, x1, y, y2 }, useApp.getState().rowRange);
      if ("rows" in r) {
        select(r.rows);
        remember({ x: [x0, x1], ...(y ? { y } : {}), ...(y2 ? { y2 } : {}) });
      } else toast(`couldn't select those points: ${r.refused}`, "danger");
    }, onLoadFailure);
  }

  // The lasso's and the Pick tool's gestures each arrive on their own callback; both are lazy and share one chunk.
  function onGesture(run: (m: typeof import("../../lib/plotLassoMask"), payload: PlotPayload, ds: Dataset) => void) {
    if (!displayPayload || !active) return;
    const [payload, ds] = [displayPayload, active];
    void runLazy("Working on points…", () => import("../../lib/plotLassoMask")).then((m) => run(m, payload, ds), onLoadFailure);
  }
  // Lasso Mask (gap audit 4 G19): mask / unmask what the outline encloses, one undo step.
  const onLasso = (u: uPlot, poly: [number, number][], unmask: boolean) => onGesture((m, p, ds) => m.lassoMask(u, p, plotted, ds, poly, unmask));
  // Pick points (item 22): a click, on its own channel (never the lasso's outline).
  const onPick = (u: uPlot, at: [number, number]) => onGesture((m, p, ds) => m.pickAt(u, p, plotted, ds, at));

  // Gap audit 2 #8: a double-click in the plot area is held back from uPlot's
  // own re-fit (document capture runs before its listener on `u.over`) until
  // the lazy `curveDoubleClick` decides: Plot Details on a curve, re-fit on
  // empty space. The axes keep their Axis dialog (outside `u.over`). Re-bound
  // every render (no deps): it reads this render's `plotted` and `resetView`.
  useEffect(() => {
    // The press an object plugin (note, shape, reference line) claimed with preventDefault is the gesture's owner, by its
    // own geometric hit test: the cursor alone is not proof (a note's own handler has already changed it by now).
    let press: MouseEvent | null = null;
    const onPress = (e: MouseEvent) => { press = e; };
    const onDbl = (e: MouseEvent) => {
      const u = plotRef.current;
      if (!u?.over?.contains(e.target as Node)) return;
      if (press?.defaultPrevented) return;
      // An annotation, text box, shape or reference line under the pointer owns
      // the gesture (its plugin shows a move / resize cursor on hover and edits
      // on its own double-mousedown): leave this double-click to it, even when
      // the object sits on a curve. Only a curve alone opens Plot Details.
      if (OBJECT_CURSORS.has(u.over.style.cursor)) return;
      e.stopPropagation();
      const { clientX, clientY } = e;
      void runLazy("Loading curve formatting…", () => import("./curveDoubleClick")).then(
        (m) => m.plotDoubleClick(u, clientX, clientY, plotted, resetView, useApp.getState().regionShades),
        onLoadFailure,
      );
    };
    const offPress = listenEachDocument("mousedown", onPress, true);
    const offDbl = listenEachDocument("dblclick", onDbl, true);
    return () => (offPress(), offDbl());
  });

  // P2.8 residual (b): a half-open limit crossed the data, so the axis is on auto;
  // "log": a typed side <= 0 was dropped on a log or reciprocal axis (lib/canvasLims.drawableLim).
  const onLimCrossed = (axis: "x" | "y", why?: "log") =>
    useApp.getState().setStatus(
      `${axis.toUpperCase()} limit ${why ? "at or below zero is ignored on a log or reciprocal axis" : "crosses the data range, so the axis is back on auto"}.`,
    );

  return {
    onLimCrossed,
    resetView,
    smartScale,
    savePng,
    copyData,
    saveData,
    copyFigure,
    copyFigureSvg,
    snapshot,
    onRegionSelect,
    onRangeSelect,
    onLasso,
    onPick,
  };
}
