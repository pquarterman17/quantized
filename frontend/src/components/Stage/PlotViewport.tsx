// The plot render core: the uPlot create/resize/destroy lifecycle, driven
// entirely by props (payload + view/style config + size via its own
// ResizeObserver) — NO store reads. Split out of PlotStage.tsx
// (MULTI_PLOT_PLAN item 1 / PROJECT_ORGANIZATION_PLAN #10) so the same core
// can later mount per-window (item 4), fed by a background window's `PlotView`
// snapshot instead of the live singleton store fields, with no change to this
// file. `plotRef` is a CONTROLLED prop (not an internal ref) so the caller
// (PlotStage today; a future PlotWindowFrame) can drive toolbar/context-menu
// actions (reset view, save PNG, copy data, …) over the same uPlot instance —
// see `usePlotStageActions`.

import { useEffect, useMemo, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";

import {
  decimationEligible,
  hasErrorMapEntries,
  shouldDecimate,
  xExtent,
} from "../../lib/plotDecimate";
import { classifyLimChange, type Lim } from "../../lib/plotLimApply";
import { frameVarsPlugin } from "../../lib/uplotFrameVars";
import { belowAxisRoom } from "../../lib/noteRoom";
import type { LivePaintRef } from "../../lib/uplotLivePaint";
import { buildOpts, fontStepped } from "../../lib/uplotOpts";
import { xSortedFast } from "../../lib/uplotXRange";
import { useStableByEquality } from "../../lib/useStableByEquality";
import { registerSyncPlot, windowXSyncHook, windowYSyncHook } from "../../lib/windowsync";
// loadPlotPerfPrefs is a plain localStorage read (like uplotOpts.ts's cssVar()
// DOM read) — not a Zustand store subscription, so it doesn't break this
// file's "driven entirely by props, NO store reads" contract (same reasoning
// PreferencesDialog.tsx documents for the store-independent prefs it reads).
import { loadPlotPerfPrefs } from "../../store/prefs";
import { liveTicksPlugin } from "../../lib/liveTicksPlugin";
import { plotDecorNeeds, startupOverlayCount, useLazyPlotParts } from "./useLazyPlotParts";
import { blocksDecimation } from "../../lib/marksLoader";
import { useFormatEpoch } from "../../lib/useFormatEpoch";
import { useLivePaint } from "./useLivePaint";
import { useScatterOverlays } from "./useScatterOverlays";
import { useCanvasPointLabels } from "./usePointLabelLayout";
import { NO_LABELS } from "../../lib/pointLabelText";
import { titleBandPx } from "../../lib/textFontCss";
import { useResolvedLims } from "./useResolvedLims";
import { usePlotKeyboard } from "./usePlotKeyboard";
// The props interface lives in plotViewportProps.ts (moved verbatim to keep
// this component under its 400-line ceiling); re-exported for importers.
import type { PlotViewportProps } from "./plotViewportProps";
import { useFigureFontEpoch } from "../../lib/figureFont";
export type { PlotViewportProps };

/** The uPlot host + its create/resize/destroy effect. Renders a single
 *  absolutely-positioned div (matches today's Stage layout byte-for-byte);
 *  every other Stage chrome (toolbar, legend, readouts, context menu) is a
 *  sibling owned by the caller. */
export default function PlotViewport(props: PlotViewportProps) {
  const { displayPayload, plotRef, theme, accent, peakWizardEdit, anchorEdit, syncKey, ySyncKey, insetTop, frameVars, onLimCrossed, overlays, pointLabelLayout, ...args } =
    props;
  const hostRef = useRef<HTMLDivElement>(null);
  const lims = useResolvedLims(displayPayload, args, onLimCrossed); // half-open -> concrete pairs

  // P0.4 follow-up #8 (docs/performance_envelope.md): a committed zoom/pan
  // used to tear down and rebuild the WHOLE uPlot instance, because
  // xLim/yLim/y2Lim were create-effect deps — even though the gesture that
  // committed them (wheelZoomPlugin/panPlugin, via viewHistoryPlugin) had
  // already painted the exact same scale live via `u.setScale`. `limsRef`
  // holds the latest committed lims for the create effect to read (the
  // "latest ref" pattern — satisfies react-hooks/exhaustive-deps without a
  // disable comment, since a `.current` read isn't a tracked dependency);
  // the effect below it updates the ref on every commit and, only when the
  // live instance can't just be nudged via `u.setScale` (see
  // `classifyLimChange`'s doc), bumps `rebuildEpoch` — the ONLY thing that
  // still forces the create effect to run for a lim-only change.
  const limsRef = useRef<{ x: Lim; y: Lim; y2: Lim }>({
    x: lims.x,
    y: lims.y,
    y2: args.y2Lim ?? null,
  });
  const [rebuildEpoch, setRebuildEpoch] = useState(0), fontEpoch = useFigureFontEpoch(); // fontEpoch: the figure face arrived after the first paint, build once more
  // Numbers prefs (tick locale / Scientific) change the tick labels: rebuild.
  const fmtEpoch = useFormatEpoch();
  const decimateRowsRef = useRef<typeof import("../../lib/plotDecimateRows") | null>(null);
  // Y3+ axes (gap audit 4 G11) rebuild on any change, their committed zoom
  // too: unlike x / y / y2 there is no live nudge (eager bundle budget), so a
  // plot WITH extra axes rebuilds once per committed zoom / Back.
  const yAxes = useStableByEquality(args.yAxes);

  // Display-only edits (legend hide, colour/width/dash) patch the live
  // instance instead of rebuilding it (lib/uplotLivePaint.ts), so
  // `hidden`/`seriesStyles`/`baseLineWidth` are NOT create-effect deps:
  // useLivePaint rebuilds (via rebuildEpoch) when an edit turns out
  // structural. `hidden` stays structural for a non-monotonic x, whose y
  // range scan skips hidden series.
  // A style edit also re-derives the per-series maps below as fresh
  // identities with unchanged content (usePlotPayload), so they are held
  // stable by content — otherwise every colour edit would still rebuild.
  const seriesLabels = useStableByEquality(args.seriesLabels);
  const errorBars = useStableByEquality(args.errorBars);
  const errorSpans = useStableByEquality(args.errorSpans);
  const colorByColumns = useStableByEquality(args.colorByColumns);
  const paintRef = useRef<LivePaintRef["current"]>(null);
  const xAscending = useMemo(
    () => !displayPayload || xSortedFast(displayPayload.data[0] as (number | null)[]),
    [displayPayload],
  );
  // Y3+ (gap audit 4 G11): a hide can free or take a right-axis slot, so it rebuilds.
  const hiddenKey = xAscending && !displayPayload?.blockRows && !yAxes?.length ? "" : (args.hidden ?? []).map(Number).join("");

  // Declared BEFORE the create/destroy effect so that within a single commit
  // where a lim change lands ALONGSIDE a genuine structural change (e.g. a
  // workspace restore that sets xLim and theme together), `limsRef` is
  // already fresh by the time the create effect (below) reads it — React
  // runs same-commit effects in declaration order.
  useEffect(() => {
    const prev = limsRef.current;
    const next: { x: Lim; y: Lim; y2: Lim } = {
      x: lims.x,
      y: lims.y,
      y2: args.y2Lim ?? null,
    };
    limsRef.current = next;
    const plot = plotRef.current;
    if (!plot) return; // no live instance yet — the create effect will pick up `next` via limsRef when it (re)builds.

    let needsRebuild = false;
    (["x", "y", "y2"] as const).forEach((axis) => {
      if (axis === "y2" && !plot.scales.y2) return; // no live y2 scale to nudge (payload carries no y2 series)
      const live = plot.scales[axis];
      const kind = classifyLimChange(prev[axis], next[axis], live?.min, live?.max);
      if (kind === "apply") {
        const lim = next[axis];
        if (lim) plot.setScale(axis, { min: lim[0], max: lim[1] });
      } else if (kind === "rebuild") {
        needsRebuild = true;
      }
    });
    if (needsRebuild) setRebuildEpoch((e) => e + 1);
    // plotRef is a stable RefObject identity for this component's lifetime
    // (owned by the caller, e.g. PlotStage's own useRef) — listed so
    // exhaustive-deps doesn't warn; it never actually changes across renders.
  }, [lims.x, lims.y, args.y2Lim, plotRef]);

  // (Re)create the uPlot instance when payload / size / theme change.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !displayPayload) {
      plotRef.current?.destroy();
      plotRef.current = null;
      return;
    }
    const w = host.clientWidth || 600;
    // uPlot's title div sits above the plot and its height is NOT counted in the
    // height we pass, so reserve room for it (matches the .u-title CSS height) to
    // keep the x-axis inside the overflow-hidden host.
    const titleH = args.title?.trim() ? titleBandPx(args.titleFont) : 0;
    const h = Math.max(1, (host.clientHeight || 400) - titleH);
    plotRef.current?.destroy();
    // Read the LATEST committed lims through the ref (see its declaration
    // above), never `args.xLim`/`yLim`/`y2Lim` directly: this is what lets
    // xLim/yLim/y2Lim stay OFF this effect's own deps below while every
    // structural rebuild (payload/theme/tool/… change) still bakes in the
    // current view instead of whatever lim happened to be true the last time
    // THIS effect ran.
    const curLims = limsRef.current;
    const opts = (args.fitOpts ?? ((_w: number, _h: number, o: uPlot.Options) => o))(w, h, buildOpts(displayPayload, {
      ...args,
      seriesLabels,
      errorBars,
      errorSpans,
      colorByColumns,
      xLim: curLims.x,
      yLim: curLims.y,
      y2Lim: curLims.y2,
      width: w,
      height: h,
      peakWizardEdit: peakWizardEdit && {
        markers: peakWizardEdit.markers,
        onAdd: peakWizardEdit.addPeakAt,
        onRemove: peakWizardEdit.removePeak,
      },
      anchorEdit: anchorEdit && {
        getAnchors: anchorEdit.getAnchors,
        onAdd: anchorEdit.addAnchor,
        onMove: anchorEdit.moveAnchor,
        onRemove: anchorEdit.removeAnchor,
      },
    }));
    paintRef.current = args; // what useLivePaint patches from
    // Frame-rect bridge (decode #52): publish the plotting-area rect as CSS
    // vars on `.qzk-stage` so a frame-anchored PlotLegend can place itself via
    // calc(). Patched post-buildOpts (like `syncKey`) and only for the main
    // stage (`frameVars`) — background/snapshot/panel windows mount no legend,
    // so they keep their plugin-free data pipeline.
    if (frameVars) opts.plugins = [...(opts.plugins ?? []), frameVarsPlugin()];
    if (frameVars) { // the main stage: an imported note Origin hangs under the axis gets its room below the plot (lib/noteRoom)
      const turned = opts.scales?.x?.ori === 1; // horizontal bars: the vertical axis is X
      const along = turned ? opts.scales?.x : opts.scales?.y;
      const room = belowAxisRoom({
        annotations: args.annotations, vertical: turned ? curLims.x : curLims.y, width: w, height: h, baseFont: "11px sans-serif",
        skip: !!along && (along.dir === -1 || (along.distr ?? 1) !== 1),
      });
      if (room > 0) {
        const [t, r, bt, l] = opts.padding ?? [null, null, null, null];
        const more = typeof bt === "function" ? (...x: Parameters<typeof bt>) => bt(...x) + room : (bt ?? 0) + room;
        opts.padding = [t ?? null, r ?? null, more, l ?? null];
      }
    }
    if (syncKey) {
      // Item 13 (cross-window link groups) — the MultiPanelStage sync idiom,
      // applied POST-buildOpts so no other buildOpts caller changes: cursor
      // sync via uPlot's own registry keyed by `syncKey`; x-zoom/pan sync via
      // the `lib/windowsync` group registry (its hook APPENDS to any hooks
      // buildOpts set — never clobbers `setSelect`).
      opts.cursor = { ...opts.cursor, sync: { key: syncKey } };
      opts.hooks = {
        ...opts.hooks,
        setScale: [...(opts.hooks?.setScale ?? []), windowXSyncHook(syncKey)],
      };
    }
    // Gap audit 4 G19: the Y link group, the same idiom on the primary Y.
    if (ySyncKey) opts.hooks = { ...opts.hooks, setScale: [...(opts.hooks?.setScale ?? []), windowYSyncHook(ySyncKey)] };
    // View-window min/max decimation (P0.4): patched post-buildOpts, same
    // idiom as frameVars/syncKey above, so it applies to every PlotViewport
    // caller (main stage, background/panel/snapshot windows) with no per-
    // caller wiring. `lib/plotDecimate.ts` is the single chokepoint — see its
    // header for the full mechanism and `decimationEligible`'s doc for every
    // guard (overlays/companions, non-ascending x, error bars, scatter mode).
    // P3.4: `displayPayload.decimated` means the SERVER already bucketed this
    // payload to (approximately) the draw contract before it crossed the wire
    // (usePlotPayload.ts's fetch effect requested it) — re-bucketing an
    // already-bucketed row set client-side would only discard picked extrema
    // for no size/latency gain, so that path is skipped entirely here. Client
    // decimation stays live for the offline fallback (`buildColumns` never
    // sets `decimated`) and for any payload the server declined to decimate
    // (non-ascending x, error bars, etc. — `fromResponse` sets `decimated:
    // false` in every such case, so this gate still lets the client's OWN
    // (differently-scoped) eligibility checks run normally).
    const fullX = displayPayload.data[0] as (number | null)[];
    const decimate =
      !displayPayload.decimated &&
      loadPlotPerfPrefs().decimateDensePlots &&
      shouldDecimate(fullX.length, w) &&
      decimationEligible({
        seriesColumnCount: displayPayload.series.length,
        plottedCount: args.plotted?.length,
        xAscending,
        // M1: reads through the ONE shared predicate (lib/plotDecimate.ts)
        // every hasErrorBars/hasErrorSpans call site now uses — here it's
        // the trivial "already-precise Map" case, see that helper's doc.
        hasErrorBars: hasErrorMapEntries(errorBars),
        hasErrorSpans: hasErrorMapEntries(errorSpans),
        defaultTrace: args.defaultTrace,
        hasColorByColumns: !!(colorByColumns && colorByColumns.size > 0) || blocksDecimation(args.seriesStyles ?? [], fullX.length),
      });
    let plotData = displayPayload.data;
    // The client decimator is a lazy chunk (lib/plotDecimateRows.ts): the first
    // dense offline plot draws raw rows, then rebuilds once it lands.
    const rows = decimateRowsRef.current;
    if (decimate && !rows) {
      void import("../../lib/plotDecimateRows").then((m) => {
        decimateRowsRef.current = m;
        setRebuildEpoch((e) => e + 1);
      }).catch(() => undefined); // a failed load just leaves the raw plot
    }
    if (decimate && rows) {
      // uPlot.AlignedData's y-column element type is `number | null | undefined`
      // (TypedArray-friendly); this codebase's own columns only ever use `null`
      // for a missing value (never `undefined` — see plotdata.ts), so the same
      // `as (number | null)[][]` narrowing plotdata.ts already uses throughout
      // (e.g. maskExcludedPayload) applies here too.
      const fullData = displayPayload.data as (number | null)[][];
      const [x0, x1] = curLims.x ?? xExtent(fullX) ?? [0, 1];
      plotData = rows.buildDecimatedData(fullData, x0, x1, w) as uPlot.AlignedData;
      opts.plugins = [...(opts.plugins ?? []), rows.decimatePlugin(() => fullData)];
    }
    // The focused stage (the one recording view history) publishes the tick
    // increments it draws, offered to an export as a hint (lib/liveTickSteps.ts).
    if (args.onViewChange) opts.plugins = [...(opts.plugins ?? []), liveTicksPlugin()];
    const plot = new uPlot(opts, plotData, host);
    plotRef.current = plot;
    const unregister = syncKey ? registerSyncPlot(syncKey, plot) : null;
    const unregisterY = ySyncKey ? registerSyncPlot(ySyncKey, plot) : null;

    let lastWidth = w;
    let lastHeight = h;
    const ro = new ResizeObserver(() => {
      const width = host.clientWidth || w;
      const height = Math.max(1, (host.clientHeight || 400) - titleH);
      // Chromium can deliver duplicate observations while a parent flex/grid
      // layout settles. uPlot's setSize performs canvas allocation and a full
      // redraw, so an equality guard is much cheaper than asking it to prove
      // that an unchanged box is unchanged.
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      if (fontStepped(args.fontSize, width, w) || args.fitStepped?.(width, height, w, h)) setRebuildEpoch((e) => e + 1);
      plotRef.current?.setSize({ width, height });
    });
    ro.observe(host);
    return () => {
      ro.disconnect();
      unregister?.();
      unregisterY?.();
      plotRef.current?.destroy();
      plotRef.current = null;
    };
    // theme/accent recolor from fresh tokens (see the prop doc above); tool
    // rebuilds the cursor/drag config + plugins; gadgetMode swaps the qfit
    // tool's plugin (ROI band vs paired cursors) — a discrete pick, not a
    // live-drag value. qfitRoi/gadgetCursors are read imperatively by the
    // caller (NOT reactive deps here) so a live drag never tears this
    // instance down; peakWizardEdit IS a normal reactive dep — a discrete
    // add/remove click, not a live drag. args.bg (item 18) rebuilds so a
    // window's background-override toggle re-resolves axis/grid/ink colours
    // and the literal-colour contrast substitution immediately.
    //
    // xLim/yLim/y2Lim are DELIBERATELY not deps here (P0.4 follow-up #8):
    // the lim-tracking effect above classifies every commit and either
    // nudges the live instance via `u.setScale` (the common case — see
    // `classifyLimChange`'s doc) or bumps `rebuildEpoch`, which IS a dep,
    // for the rarer autoscale-restore/shape-change case. xStep/yStep/y2Step
    // stay as-is: a commit that nulls a previously-set tick step still
    // rebuilds once (acceptable and rare — steps only change alongside a
    // lim edit, which no longer forces this effect on its own).
    //
    // `args` itself is DELIBERATELY not a dep (R9): every field this effect
    // actually reads must be flattened into the array below one-by-one —
    // that's why `buildOpts`'s many optional knobs are individually spread
    // out instead of just listing `args`. `args` is the rest-spread of
    // `props` (line 89), so it's a BRAND NEW object identity every render
    // regardless of whether any field changed; depending on it directly would
    // tear down and rebuild the whole uPlot instance on every parent render
    // (exactly the P0.4 regression this file's other comments describe
    // fixing for xLim/yLim/y2Lim). Any `args.*` field this effect reads must
    // either have its own line below, or be read only through
    // `limsRef`/imperatively (see the surrounding comments) with its
    // exclusion documented — code review (R9 F1) caught `y2Fmt` reaching
    // `buildOpts`'s y2 tick formatter with NEITHER, a real stale-render bug
    // (PlotViewport.test.tsx's "rebuilds when y2Fmt changes" pins it now).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `args` deliberately excluded, see comment above; every field it reads is individually listed below.
  }, [
    displayPayload,
    theme,
    accent,
    peakWizardEdit,
    anchorEdit,
    rebuildEpoch, fontEpoch,
    fmtEpoch,
    plotRef,
    frameVars,
    args.yScale,
    args.xScale,
    args.xStep,
    args.yStep,
    args.y2Scale,
    args.y2Step,
    args.xFmt,
    args.yFmt,
    args.y2Fmt,
    yAxes,
    args.showGrid,
    args.axisBox, args.xReversed, args.exchangeXY, args.waterfallFill, args.plotFrame,
    args.fontSize,
    args.defaultTrace,
    args.wheelZoom,
    args.title,
    args.titleFont,
    args.xAxisLabel,
    args.yAxisLabel,
    args.y2AxisLabel,
    args.refLines,
    args.annotations,
    args.annotationEdit,
    args.axisLabelEdit,
    args.shapes,
    args.shapeEdit,
    args.shapeDraw,
    args.regionShades,
    args.seriesCycle,
    args.plotted,
    seriesLabels,
    errorBars,
    errorSpans,
    colorByColumns,
    hiddenKey,
    args.tool,
    args.integral,
    args.fwhmResult,
    args.gadgetMode,
    args.bg,
    syncKey,
    ySyncKey,
  ]);

  // Display-only edits patch the live instance (after the create effect: see useLivePaint).
  useLivePaint(plotRef, paintRef, displayPayload, args, xAscending, limsRef, () => setRebuildEpoch((e) => e + 1));
  // On-demand plugins, and a rebuild once the startup chunks settle (figures leftover g).
  // A non-monotonic-x line is drawn by the region-decor chunk too (lib/uplotLoopLine.ts).
  const decor = plotDecorNeeds(
    [args.title, args.xAxisLabel, args.yAxisLabel, args.y2AxisLabel, ...(seriesLabels ?? [])],
    displayPayload, args.annotations, startupOverlayCount({ w: peakWizardEdit || anchorEdit ? { on: 1 } : null, r: args.refLines, s: args.regionShades, errorBars, errorSpans, colorByColumns, l: xAscending ? null : displayPayload?.series }), args.seriesStyles, args.exchangeXY, args.waterfallFill,
  );
  useLazyPlotParts([args.xFmt, args.yFmt, args.y2Fmt], args.tool, () => setRebuildEpoch((e) => e + 1), { ...decor, regionResult: !!(args.integral || args.fwhmResult), shapes: !!(args.shapes?.length || args.shapeDraw?.drawKind), annotations: !!args.annotations?.length });

  useScatterOverlays(plotRef, displayPayload, overlays, { xScale: args.xScale ?? "linear", yScale: args.yScale ?? "linear", exchangeXY: args.exchangeXY }, args.hidden, args.seriesStyles); // gap audit 8: line of fit / smoother / ellipse
  useCanvasPointLabels(plotRef, pointLabelLayout ?? NO_LABELS, args.plotted ?? []); // gap audit 8: point labels
  const kb = usePlotKeyboard({ plotRef, payload: displayPayload, hidden: args.hidden, onViewChange: args.onViewChange, onReadout: args.onReadout, xLabel: args.xAxisLabel, yLabel: args.yAxisLabel });
  return (
    <div ref={hostRef} {...kb.hostProps} style={{ position: "absolute", inset: 8, top: insetTop === undefined ? 8 : `max(${insetTop}px, var(--qz-dock-clear, 0px))`, right: "var(--qz-plot-right,8px)" }}>
      <span className="qz-sr-only" aria-live="polite" data-plot-kb-live="">{kb.live}</span>
    </div>
  );
}
