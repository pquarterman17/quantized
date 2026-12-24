// Right-click context menu for the focused plot canvas (the owner's ask:
// "edit plots imported from Origin without hunting the Inspector"). Wires the
// pure hit-test (lib/plotHitTest) + menu-spec builder (lib/plotMenu) to the live
// uPlot instance and the store: it reads pixel positions off the instance to
// find the nearest curve + the axis zone under the cursor, builds a context
// object of EXISTING store actions, and renders <ContextMenu>. Origin-imported
// and native plots share every store field, so both edit identically here.

import "../../store/moreActionsWarm";
import { type RefObject, useMemo } from "react";
import type uPlot from "uplot";

import { fixedLim, type HalfLim } from "../../lib/axisLim";
import { parseLimFields } from "../../lib/axisLimFields";
import { curveRebindItems } from "./curveRebindMenu";
import { drawnSeriesStyle } from "../../lib/drawnSeriesStyle";
import { exchangeBlocker, toggleExchangeXY } from "../../lib/exchangeXY";
import { fullPlottedX } from "../../lib/fitselectionActions";
import type { PlotPayload } from "../../lib/plotdata";
import { buildPlotMenu, type LegendCorner, type MenuSeries } from "../../lib/plotMenu";
import { plotRangeSelection } from "../../lib/plotRangeSelection";
import { excludedSet } from "../../lib/rowstate";
import type { MarkerShape } from "../../lib/types";
import { buildFileCommands } from "../../commands/fileCommands";
import { graphFormatCommand, sendFigureToReport } from "../../commands/plotCommands";
import { runAction } from "../../store/commands";
import { openFigureDialog } from "../../store/figureDialogs";
import { requestPeakFitRange } from "../../store/peakFitRange";
import { useApp } from "../../store/useApp";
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
  plotRef: RefObject<uPlot | null>;
  payload: PlotPayload;
  /** Dataset channel index for each plotted display-series (overlays excluded). */
  plotted: number[];
  /** Visibility per display-series (true = hidden), 1:1 with payload.series. */
  hidden?: boolean[];
  actions: PlotStageActions;
  onClose: () => void;
}

/** "Link X / Y axis with…" (lib/windowLinkX.ts, loaded on demand). */
const linkAxis = (name: "linkXAxisWith" | "linkYAxisWith") => () =>
  void runLazy("Loading window links…", () => import("../../lib/windowLinkX")).then((m) => m[name](), onLoadFailure);

export default function PlotContextMenu({ x, y, plotRef, payload, plotted, hidden, actions, onClose }: Props) {
  const items = useMemo(() => {
    // Snapshot the store at open time — the menu is single-shot (every action
    // calls onClose), so it never needs to react to later store changes.
    const st = useApp.getState();
    const u = plotRef.current;
    const hasY2 = (st.y2Keys?.length ?? 0) > 0;
    const { series: nearIdx, zone, dataX, dataY } = hitTest(u, x, y, plotted, hidden, hasY2, HIT_PX);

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
    // Draw-order reorder (GUI_INTERACTION #3 sub-item 4) — the same swap-with-
    // neighbor `plotted` mutation PlotLegend's own `move` uses, so the canvas
    // right-click curve menu and the legend menu agree on what "earlier"/
    // "later" mean.
    const seriesIdx = (channel: number) => plotted.indexOf(channel);
    const canMoveSeries = (channel: number, dir: -1 | 1) => {
      const i = seriesIdx(channel);
      const j = i + dir;
      return i >= 0 && j >= 0 && j < plotted.length;
    };
    const moveSeries = (channel: number, dir: -1 | 1) => {
      const i = seriesIdx(channel);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= plotted.length) return;
      const order = [...plotted];
      [order[i], order[j]] = [order[j], order[i]];
      st.setSeriesOrder(order);
    };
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
      void createAnnotationFromDialog({ x: dataX, y: dataY, title: "Add text", flipToPointer: true });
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
    const hit = activeDs && zone === "plot" ? pointNear(u, x, y, payload, plotted, activeDs, st.xKey, st.rowRange) : null;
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

    return buildPlotMenu({
      series,
      zone,
      hasY2,
      canHide: visibleCount > 1,
      xScale: st.xScale,
      yScale: st.yScale,
      y2Scale: y2ScaleEff,
      showGrid: st.showGrid,
      showLegend: st.showLegend,
      legendPos: st.legendPos as LegendCorner,
      legendStatic: st.legendStatic,
      setColor: (ch, color) => st.setSeriesStyle(ch, { color }),
      setLine: (ch, line) => st.setSeriesStyle(ch, { line }),
      setWidth: (ch, width) => st.setSeriesStyle(ch, { width }),
      setMarker: (ch, marker, shape?: MarkerShape) =>
        st.setSeriesStyle(ch, { marker, ...(shape ? { markerShape: shape } : {}) }),
      resetStyle: st.resetSeriesStyle,
      toggleHidden: st.toggleHidden,
      rename,
      toggleY2,
      moveSeries,
      canMoveSeries,
      setXScale: st.setXScale,
      setYScale: st.setYScale,
      setY2Scale: st.setY2Scale,
      autoscaleX: () => navLim("x")(null),
      autoscaleY: () => navLim("y")(null),
      autoscaleY2: () => st.setY2Lim(null),
      limitsX: () => editLimits("x", st.xLim, navLim("x")),
      limitsY: () => editLimits("y", st.yLim, navLim("y")),
      // y2 has no half-open limit: one blank side leaves it unchanged.
      limitsY2: () => editLimits("y2", st.y2Lim, (lim) => (!lim || fixedLim(lim)) && st.setY2Lim(fixedLim(lim))),
      setShowGrid: st.setShowGrid,
      setShowLegend: st.setShowLegend,
      setLegendPos: (pos) => st.setLegendPos(pos),
      setLegendStatic: st.setLegendStatic,
      resetView: actions.resetView,
      copyFigure: actions.copyFigure,
      copyFigureSvg: actions.copyFigureSvg,
      // P3.6: the SAME lazy path as the Plot-menu command (runLazy busy
      // indicator + load-failure toast); the command and the figure-spec
      // builder behind it stay off the eager path.
      sendToReport: () => void sendFigureToReport(useApp.getState),
      // The Plot ▸ Export figure… command itself (same run body and guards).
      exportFigure: () => {
        const cmd = buildFileCommands(useApp.getState).find((a) => a.id === "export-figure");
        if (cmd) runAction(cmd);
      },
      copyImage: actions.snapshot,
      savePng: actions.savePng,
      copyData: actions.copyData,
      setTool: st.setPlotTool,
      addTextHere,
      peakRange,
      fitPeakRange,
      pointMask,
      sliceItems: sliceItems(plotRef.current, st, payload, sel.length),
      pointUnder,
      curveExtras: series ? curveRebindItems(st, series.channel, plotted) : undefined,
      layerContents: activeDs ? openLayerContents : undefined,
      legendFormat: activeDs ? () => openFigureDialog({ kind: "legend" }) : undefined,
      exchange: { on: st.exchangeXY, blocker: exchangeBlocker(st), toggle: () => toggleExchangeXY(useApp) },
      pasteFormatParts: activeDs ? () => graphFormatCommand(useApp.getState, (m) => m.pasteStageFormatParts) : undefined,
      colorGradient: activeDs ? () => openFigureDialog({ kind: "colorGradient" }) : undefined,
      ...(st.plotWindows.filter((w) => w.kind === "plot").length > 1 ? { linkXAxis: linkAxis("linkXAxisWith"), linkYAxis: linkAxis("linkYAxisWith") } : {}),
      axisSettings: (axis) => openFigureDialog({ kind: "axis", axis }),
      openDetails: (channel) => openFigureDialog({ kind: "plotDetails", channel }),
    });
    // Single-shot menu (every action calls onClose): rebuild only if the anchor
    // moves. The store snapshot is captured at open time — correct because a
    // pick immediately closes the menu.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- payload/plotted/hidden/actions/plotRef omitted: a snapshot taken at (x, y), so entries never remap under the pointer
  }, [x, y]);

  return <ContextMenu x={x} y={y} items={items} help={{ label: "plots", query: "plot" }} onClose={onClose} />;
}
