// Right-click context menu for the focused plot canvas (the owner's ask:
// "edit plots imported from Origin without hunting the Inspector"). Wires the
// pure hit-test (lib/plotHitTest) + menu-spec builder (lib/plotMenu) to the live
// uPlot instance and the store: it reads pixel positions off the instance to
// find the nearest curve + the axis zone under the cursor, builds a context
// object of EXISTING store actions, and renders <ContextMenu>. Origin-imported
// and native plots share every store field, so both edit identically here.

import "../../store/moreActionsWarm";
import { type RefObject, useEffect, useMemo, useState } from "react";
import type uPlot from "uplot";

import { fixedLim, type HalfLim } from "../../lib/axisLim";
import { parseLimFields } from "../../lib/axisLimFields";
import { curveRebindItems } from "./curveRebindMenu";
import { drawnSeriesStyle } from "../../lib/drawnSeriesStyle";
import { exchangeBlocker, toggleExchangeXY } from "../../lib/exchangeXY";
import { fullPlottedX } from "../../lib/fitselectionActions";
import type { PlotPayload } from "../../lib/plotdata";
import { buildPlotMenu, type LegendCorner, type MenuAxis, type MenuSeries, type OrderMove } from "../../lib/plotMenu";
import { legendBoxMenu } from "./plotmenu/legendMenu";
import { canReorder, reorder } from "../../lib/plotOrder";
import { plotRangeSelection } from "../../lib/plotRangeSelection";
import { excludedSet } from "../../lib/rowstate";
import type { AxisScale, MarkerShape } from "../../lib/types";
import { buildFileCommands } from "../../commands/fileCommands";
import { buildPlotCommands, graphFormatCommand, sendFigureToReport } from "../../commands/plotCommands";
import { runAction } from "../../store/commands";
import { openFigureDialog } from "../../store/figureDialogs";
import { requestPeakFitRange } from "../../store/peakFitRange";
import { usePlotSelection } from "../../store/plotSelection";
import { useApp, type AppState } from "../../store/useApp";
import ContextMenu from "../overlays/ContextMenu";
import { askParams } from "../overlays/ParamDialog";
import { sliceItems } from "./plotSliceMenu";
import { createAnnotationFromDialog } from "./annotationShapeActions";
import { hiddenByFilter, hitTest, pointNear } from "./curveHit";
import { openLayerContents } from "../../lib/plotSelectedTogether";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import type { PlotStageActions } from "./usePlotStageActions";
import { selectFocusedWindowCycles } from "./useStageSeriesCycle";

// A right-click further than this (px) from every curve shows axis/plot entries
// only — no spurious "nearest series" header for a click in empty plot space.
const HIT_PX = 44;

interface Props {
  /** Client coords of the right-click (the menu anchor). */
  x: number;
  y: number;
  /** Opened from the keyboard: the plot's own menu, whatever lies at the anchor. */
  k?: boolean;
  plotRef: RefObject<uPlot | null>;
  payload: PlotPayload;
  /** Dataset channel index for each plotted display-series (overlays excluded). */
  plotted: number[];
  /** Visibility per display-series (true = hidden), 1:1 with payload.series. */
  hidden?: boolean[];
  actions: PlotStageActions;
  onClose: () => void;
}

/** What the open menu's rows were built for: the graph and its columns (a channel is a column number). */
const menuSubject = (s: AppState): string =>
  JSON.stringify([s.activeId, s.focusedWindowId, s.datasets.find((d) => d.id === s.activeId)?.data.labels]);

/** From the keyboard: the focused axis' own menu (Stage/axisGestureDom marks them), else the plot's. */
const focusedAxis = (doc: Document | undefined): "plot" | MenuAxis => {
  const key = (doc?.activeElement as HTMLElement | null)?.dataset?.qzAxis;
  return key === "x" || key === "y" || key === "y2" ? key : "plot";
};

/** Run a pick that loads first; dropped if the graph is another one by the time it has loaded. */
const picked = (run: (m: typeof import("./plotMenuRun")) => void) => {
  const subject = menuSubject(useApp.getState());
  void runLazy("Loading plot actions…", () => import("./plotMenuRun")).then((m) => {
    if (menuSubject(useApp.getState()) === subject) run(m);
  }, onLoadFailure);
};

/** "Link X / Y axis with…" (lib/windowLinkX.ts, loaded on demand). */
const linkAxis = (name: "linkXAxisWith" | "linkYAxisWith") => () =>
  void runLazy("Loading window links…", () => import("../../lib/windowLinkX")).then((m) => m[name](), onLoadFailure);

export default function PlotContextMenu({ x, y, k, plotRef, payload, plotted, hidden, actions, onClose }: Props) {
  // The rows name columns of the graph they were opened on: once another one is shown they would edit that instead.
  const subject = useApp(menuSubject);
  const [openedOn] = useState(subject);
  useEffect(() => {
    if (subject !== openedOn) onClose();
  }, [subject, openedOn, onClose]);

  const items = useMemo(() => {
    // Snapshot the store at open time — the menu is single-shot (every action
    // calls onClose), so it never needs to react to later store changes.
    const st = useApp.getState();
    const u = plotRef.current;
    const hasY2 = (st.y2Keys?.length ?? 0) > 0;

    // The legend box (its rows stop their own right-click).
    const doc = u?.root?.ownerDocument;
    if (!k && doc?.elementFromPoint?.(x, y)?.closest(".qzk-legend")) {
      return legendBoxMenu({
        legendPos: st.legendPos as LegendCorner,
        legendStatic: st.legendStatic,
        setLegendPos: st.setLegendPos,
        setLegendStatic: st.setLegendStatic,
        hide: () => st.setShowLegend(false),
        format: st.datasets.some((d) => d.id === st.activeId) ? () => openFigureDialog({ kind: "legend" }) : undefined,
      });
    }

    const hitAt = hitTest(u, x, y, plotted, hidden, hasY2, HIT_PX);
    // Shift+F10 / the Menu key has no position of its own: it means the focused axis, else the selected curve, else the plot.
    const focusSel = k ? usePlotSelection.getState().sel : null;
    const selected = focusSel?.kind === "series" ? plotted.indexOf(focusSel.channel) : -1;
    const { series: nearIdx, zone, dataX, dataY } = k ? { ...hitAt, series: selected < 0 ? null : selected, zone: focusedAxis(doc) } : hitAt;

    // Resolve the hit-tested series into the menu-spec shape.
    let series: MenuSeries | null = null;
    if (nearIdx != null) {
      const channel = plotted[nearIdx];
      const spec = payload.series[nearIdx];
      const def = spec?.unit ? `${spec.label} (${spec.unit})` : (spec?.label ?? `series ${channel}`);
      series = {
        channel,
        label: st.seriesLabels[channel] ?? def,
        style: st.seriesStyles[channel] ?? {},
        // The focused canvas' own cycle decision (useStageSeriesCycle), at the
        // same display position it draws this series.
        drawn: drawnSeriesStyle(st.seriesStyles[channel], nearIdx, plotted.length, selectFocusedWindowCycles(st, plotted.length)),
        hidden: st.hiddenChannels.includes(channel),
        onY2: (st.y2Keys ?? []).includes(channel),
      };
    }
    const visibleCount = plotted.filter((c) => !st.hiddenChannels.includes(c)).length;

    // Move a channel between the primary and secondary Y axis (PlotLegend's rule).
    const toggleY2 = (channel: number) => {
      const set = new Set(st.y2Keys ?? []);
      if (set.has(channel)) set.delete(channel);
      else set.add(channel);
      st.setY2Keys(set.size ? [...set] : null);
    };
    // Draw order: the same `plotted` permutation PlotLegend's own reorder writes, so the canvas menu and the legend
    // agree on what under and over mean (lib/plotOrder.ts).
    const canMoveSeries = (channel: number, dir: -1 | 1) => canReorder(plotted, channel, dir);
    const order = (channel: number, move: OrderMove) => st.setSeriesOrder(reorder(plotted, channel, move));
    const rename = (channel: number) => {
      void askParams("Rename series", [
        { key: "label", label: "Label", type: "text", default: st.seriesLabels[channel] ?? series?.label ?? "" },
      ], { confirmLabel: "Rename" }).then((v) => {
        if (v) st.setSeriesLabel(channel, String(v.label));
      });
    };
    // Set-limits dialog seeded from the current manual range or, with none, the
    // live scale. A blank side is auto for that side (half-open, lib/axisLim.ts):
    // shown blank, saved as null. Text fields, as a blank number field reads 0.
    const editLimits = (
      scaleKey: string,
      cur: HalfLim | null,
      setter: (lim: HalfLim | null) => void,
    ) => {
      const sc = plotRef.current?.scales?.[scaleKey];
      const side = (i: 0 | 1) => String((cur ? cur[i] : i ? sc?.max : sc?.min) ?? (cur ? "" : i));
      // A descending committed pair is a deliberately reversed axis: keep its order.
      const reversed = !!fixedLim(cur) && cur![0]! > cur![1]!;
      void askParams("Set axis limits", [
        { key: "min", label: "Min", type: "text", default: side(0), hint: "Blank = auto" },
        { key: "max", label: "Max", type: "text", default: side(1), hint: "Blank = auto" },
      ], { confirmLabel: "Apply" }).then((v) => {
        if (!v) return;
        const [a, b] = [String(v.min), String(v.max)];
        const asc = parseLimFields(a, b);
        if (asc !== undefined) return setter(asc);
        const swapped = parseLimFields(b, a); // typed high -> low
        if (swapped) setter(reversed ? [swapped[1], swapped[0]] : swapped);
      });
    };
    // A range typed here, or autoscaled, is a view change like a drag or a wheel zoom: Alt+Left (Back) returns to the range before it
    // (it used to leave no step, so the typed range could only be retyped). Read at confirm time, the dialog being asynchronous.
    const navLim = (axis: "x" | "y") => (lim: HalfLim | null) => {
      const now = useApp.getState();
      const before = { xLim: now.xLim, yLim: now.yLim };
      now.recordView(before, axis === "x" ? { ...before, xLim: lim } : { ...before, yLim: lim });
    };
    const y2ScaleEff = st.y2Scale ?? st.yScale;

    // UX-R6 manual annotation: `dataX`/`dataY` were already converted from the
    // right-click's CLIENT position ABOVE, inside `hitTest`, at menu-open
    // time — closed over here, NOT recomputed at menu-ITEM-click time. The
    // menu is deliberately non-reactive (this whole `items` block is a
    // store snapshot captured at open time), so redoing the pixel->data
    // conversion later would let a live-updating/re-autoscaling plot
    // (store/liveWindowDocument.ts) re-range while the menu sits open and
    // map the SAME pixel to a DIFFERENT data point (B2) — exactly the drift
    // this snapshot approach exists to prevent. Dialog-first, create-on-
    // non-blank-resolve, tool-flip-on-successful-create-only (B1's ruling:
    // a right-click + cancelled dialog must not change the active tool,
    // unlike useShapeDraw's draw-commit, where the flip is part of the
    // gesture itself) — all via the shared helper (B4) so this sequence
    // lives in exactly one place alongside useShapeDraw's textbox path.
    const addTextHere = () => {
      if (dataX == null || dataY == null) return;
      void createAnnotationFromDialog({ x: dataX, y: dataY, title: "Add text", at: { x, y }, flipToPointer: true });
    };

    // Audit P2.4 "Peak Fitting ▸ Fit this range": the selected x-range (Gadget
    // band / ∫ region / selected rows — lib/plotRangeSelection) handed to the
    // Peak analyzer through store/peakFitRange, which applies it and finds
    // the peaks. Same open-time snapshot as everything else in this menu.
    const activeDs = st.datasets.find((d) => d.id === st.activeId) ?? null;
    const peakRange = plotRangeSelection({
      qfitRoi: st.qfitRoi,
      qfitRoiFor: st.qfitRoiFor,
      integral: st.integral,
      selection: st.selection,
      activeId: st.activeId,
      xKey: st.xKey,
      plottedX: () => (activeDs ? fullPlottedX(activeDs.data, st.xKey) : null),
    });
    const fitPeakRange = () => {
      if (!peakRange || !activeDs) return;
      requestPeakFitRange(activeDs.id, peakRange.lo, peakRange.hi);
      st.setPeakWizardOpen(true);
    };

    // Gap audit 2 #7: mask the brushed points (the Select Rows tool fills the
    // same `selection` the worksheet's row brush does) through the worksheet's
    // own row exclusion, so undo, fits, statistics and exports all follow.
    const sel = activeDs && st.selection?.datasetId === activeDs.id ? st.selection.rows : [];
    const excluded = activeDs ? excludedSet(activeDs) : new Set<number>();
    const pointMask = activeDs ? {
      selected: sel.length,
      excludedSelected: sel.filter((r) => excluded.has(r)).length,
      excluded: excluded.size,
      exclude: () => st.excludeSelectedRows(),
      include: () => {
        const picked = new Set(sel);
        st.setRowsExcluded(activeDs.id, [...excluded].filter((r) => !picked.has(r)));
        st.clearRowSelection();
      },
      includeAll: () => st.clearRowExclusions(activeDs.id),
    } : undefined;
    // Gap audit 3 N2: mask / unmask the one point under the cursor.
    const hit = activeDs && zone === "plot" && !k ? pointNear(u, x, y, payload, plotted, activeDs, st.xKey, st.rowRange) : null;
    const near = hit && "row" in hit ? hit.row : null;
    const pointUnder = hit && activeDs ? {
      row: near ?? -1,
      excluded: near !== null && excluded.has(near),
      refused: "refused" in hit ? hit.refused : near !== null ? hiddenByFilter(activeDs, near, st.datasets) : undefined,
      format: near !== null && !("refused" in hit) && st.groupKey === null && (series?.channel ?? plotted[0]) !== undefined // a grouped plot draws no row states
        ? () => openFigureDialog({ kind: "pointFormat", datasetId: activeDs.id, channel: series?.channel ?? plotted[0], row: near })
        : undefined,
      toggle: () => near !== null && st.setRowsExcluded(activeDs.id, excluded.has(near) ? [...excluded].filter((r) => r !== near) : [...excluded, near]),
    } : undefined;

    const axisScale: Record<MenuAxis, AxisScale> = { x: st.xScale, y: st.yScale, y2: y2ScaleEff };
    const setScale = { x: st.setXScale, y: st.setYScale, y2: st.setY2Scale };
    const fmt = { x: st.xFmt, y: st.yFmt, y2: st.y2Fmt ?? st.yFmt };
    const graphWindows = st.plotWindows.filter((w) => w.kind === "plot").length > 1;
    const fileCommand = (id: string) => {
      const cmd = buildFileCommands(useApp.getState).find((a) => a.id === id);
      if (cmd) runAction(cmd);
    };
    const stage = plotRef.current?.root?.closest(".qzk-stage");
    const plotCommand = (id: string) => {
      const cmd = buildPlotCommands(useApp.getState).find((a) => a.id === id);
      if (cmd) runAction(cmd);
    };

    return buildPlotMenu({
      series,
      zone,
      canHide: visibleCount > 1,
      scale: axisScale,
      tickMode: { x: fmt.x.mode, y: fmt.y.mode, y2: fmt.y2.mode },
      reversed: { x: st.xReversed, y: !!st.yFmt.reverse, y2: !!st.y2Fmt?.reverse },
      setScale: (axis, v) => setScale[axis](v),
      setTickMode: (axis, mode) => picked((m) => m.editAxis(useApp.getState, axis, (d) => ({ ...d, mode }))),
      toggleReverse: (axis) => picked((m) => m.editAxis(useApp.getState, axis, (d) => ({ ...d, reverse: !d.reverse }))),
      autoscaleAxis: (axis) => (axis === "y2" ? st.setY2Lim(null) : navLim(axis)(null)),
      setLimits: (axis) =>
        axis === "y2"
          ? // y2 has no half-open limit: one blank side leaves it unchanged.
            editLimits("y2", st.y2Lim, (lim) => (!lim || fixedLim(lim)) && st.setY2Lim(fixedLim(lim)))
          : editLimits(axis, axis === "x" ? st.xLim : st.yLim, navLim(axis)),
      axisSettings: (axis) => openFigureDialog({ kind: "axis", axis }),
      linkAxis: graphWindows ? (axis) => linkAxis(axis === "x" ? "linkXAxisWith" : "linkYAxisWith")() : undefined,
      breakAxis: (axis) =>
        axis === "x" ? plotCommand("break-x-axis") : openFigureDialog({ kind: "axis", axis: "y" }),

      showGrid: st.showGrid,
      showLegend: st.showLegend,
      setShowGrid: st.setShowGrid,
      setShowLegend: st.setShowLegend,
      resetView: actions.resetView,
      previousView: st.viewHistory.length ? () => useApp.getState().backView() : undefined,
      copyFigure: actions.copyFigure,
      copyFigureSvg: actions.copyFigureSvg,
      copyImage: actions.snapshot,
      copyData: actions.copyData,
      // The File > Export figure… command itself (same run body and guards).
      exportFigure: () => fileCommand("export-figure"),
      // P3.6: the SAME lazy path as the Plot-menu command (runLazy busy
      // indicator + load-failure toast); the command and the figure-spec
      // builder behind it stay off the eager path.
      sendToReport: () => void sendFigureToReport(useApp.getState),
      addTextHere: zone === "plot" && !k ? addTextHere : undefined,
      insert: {
        title: stage ? () => picked((m) => m.insertTitle(stage)) : undefined,
        refLine: k || zone !== "plot" || dataX == null ? undefined : () => st.addRefLine("x", dataX),
        shade: k || zone !== "plot" || dataX == null || !u ? undefined : () => picked((m) => m.insertShade(u, dataX, st.addRegionShade)),
        arrow: () => st.setDrawShapeKind("arrow"),
        inset: activeDs ? () => plotCommand("insert-inset") : undefined,
      },
      formatAxes: () => openFigureDialog({ kind: "axis", axis: "x" }),
      legendFormat: activeDs ? () => openFigureDialog({ kind: "legend" }) : undefined,
      colorGradient: activeDs ? () => openFigureDialog({ kind: "colorGradient" }) : undefined,
      exchange: { on: st.exchangeXY, blocker: exchangeBlocker(st), toggle: () => toggleExchangeXY(useApp) },
      pasteFormatParts: activeDs ? () => graphFormatCommand(useApp.getState, (m) => m.pasteStageFormatParts) : undefined,
      layerContents: activeDs ? openLayerContents : undefined,
      analyze: {
        curveFit: () => st.setCurveFitOpen(true),
        findPeaks: () => st.setPeaksOpen(true),
        baseline: () => st.setBaselineOpen(true),
        integrate: () => st.setPlotTool("integ"),
        regionStats: () => st.setPlotTool("stats"),
      },

      peakRange,
      fitPeakRange,
      pointMask,
      sliceItems: sliceItems(plotRef.current, st, payload, sel.length),
      pointUnder,

      defaultTrace: st.defaultTrace,
      setColor: (ch, color) => st.setSeriesStyle(ch, { color }),
      setStyle: st.setSeriesStyle,
      setLine: (ch, line) => st.setSeriesStyle(ch, { line }),
      setMarker: (ch, marker, shape?: MarkerShape) =>
        st.setSeriesStyle(ch, { marker, ...(shape ? { markerShape: shape } : {}) }),
      resetStyle: st.resetSeriesStyle,
      toggleHidden: st.toggleHidden,
      rename,
      toggleY2,
      order,
      canMoveSeries,
      curveExtras: series ? curveRebindItems(st, series.channel, plotted) : undefined,
      fitCurve: (channel) => picked((m) => m.fitCurve(useApp.getState, activeDs?.id, channel)),
      removeCurve: plotted.some((c) => c !== series?.channel && !st.hiddenChannels.includes(c))
        ? (channel) => picked((m) => m.removeCurve(useApp.getState, channel, plotted))
        : undefined,
      openDetails: (channel) => openFigureDialog({ kind: "plotDetails", channel }),
    });
    // Single-shot menu (every action calls onClose): rebuild only if the anchor
    // moves. The store snapshot is captured at open time — correct because a
    // pick immediately closes the menu.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- payload/plotted/hidden/actions/plotRef omitted: a snapshot taken at (x, y), so entries never remap under the pointer
  }, [x, y]);

  return <ContextMenu x={x} y={y} items={items} help={{ label: "plots", query: "plot" }} onClose={onClose} />;
}
