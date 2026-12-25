// State + imperative uPlot-instance render effect for MultiPanelStage.tsx
// (kept a thin view, the `useStatStage`/`StatStage.tsx` precedent). Extracted
// so the view component stays under the ~400-line convention once a 4th mode
// (paneled x-breaks) landed. FOUR modes share one host div; which one is
// active is now STRUCTURAL rather than a precedence chain — the store's
// `composition` is a discriminated union (`lib/composition.ts`, #54 pass A),
// so at most one kind of panel array can be non-null at a time. See
// `MultiPanelStage.tsx`'s module doc for what each mode means; this file owns
// the payload-building effects and the one DOM-manipulating uPlot-instance
// effect.
//
// Parameterized over explicit params rather than store reads (MULTI_PLOT_PLAN
// item 15, the usePlotPayload precedent): the focused `MultiPanelStage` view
// feeds it the live singleton fields (byte-identical behavior — the params
// are the exact store-selected references this hook used to read itself),
// while a background window feeds ONLY the plain per-channel stack mode from
// its own `PlotView` snapshot (`windows/BackgroundAltModes.tsx` — spatial/
// facet/break arrangements are transient singleton state and stay
// focused-only). ZERO store value imports (types only).

import { useEffect, useMemo, useRef, useState } from "react";
import uPlot from "uplot";

import { withoutLines } from "../../lib/axisFormat";
import { limOr } from "../../lib/axisLimFields";
import { drawableLim } from "../../lib/canvasLims";
import {
  breakPanelsOf,
  facetPanelsOf,
  spatialPanelsOf,
} from "../../lib/composition";
import { stackErrorSpans } from "../../lib/stackErrorSpans";
import { sharedXDomain, sharedYDomain } from "../../lib/facetDomains";
import { stackXLim } from "../../lib/stackXDomain";
import {
  facetGridSize,
  spatialGridSize,
  splitPayload,
  xZoomSyncHook,
} from "../../lib/multipanel";
import {
  columnWidths,
  cumulativeOffsets,
  rowBoundaryGaps,
  rowHeights, type PixelRect,
  spatialPixelRects,
  suppressedXIndices,
} from "../../lib/panelLayout";
import type { Readout } from "../../lib/uplotTools";
import { renderBreakPanels, resizeBreakPanels } from "./breakPanelRender";
import { withOp } from "../../store/pendingOps";
import { addPageBackdrop } from "./pageBackdrop";
import { spatialLegendPx } from "./spatialLegendSize";
import { fetchSpatialPanel, spatialEmptyNote, type SpatialFetch } from "./spatialPanelFetch";
import { renderFacetGrid, resizeFacetGrid } from "./facetGridRender";
import { useStackPayload } from "./useStackPayload";
import { panelHostStyle } from "./panelHostStyle";
import { placeSpatialPanel } from "./spatialPanelDiv";
import { onPageRoom, reserveAbove } from "../../lib/legendAboveRoom";
import { framedBandPlanFor, placeFramedPanels, plotOutsets, spatialPanelFmts, STAT_BAND_K, STAT_OUTSETS, statOutsets, textOutsets, placeAgain } from "./spatialFrameFit";
import { DROP_TITLE, panelBandInfo, samePlan, type BandPlan } from "../../lib/panelBandScale";
import { panelSeriesStyles } from "./spatialPanelStyles";
import { spatialPanelOpts, type SpatialCellCtx } from "./spatialPanelOpts";
import { clampBoxDragToPanel } from "./panelBoxSelect";
import { renderStackPanels, resizeStackPanels } from "./stackPanelRender";
import { plotDecorNeeds, startupOverlayCount, useLazyPlotEpoch } from "./useLazyPlotParts";
import type { MultiPanelStageParams, MultiPanelStageState, PageTextTarget, SpatialLegendPortal, SpatialStatPortal } from "./useMultiPanelStageTypes";
import { newPageTextLayer, publishPageFrames } from "./pageTextHost";
import { linkPanelZoom } from "./spatialLinkSync";
import { decideSharedTitles, drawSharedTitles } from "./spatialSharedTitles";
import { drawPanelTitles } from "./spatialPanelTitles";
import { pageInkColor } from "../../lib/pageInk";
import { resolvePlotBg } from "../../lib/uplotOpts";
import type { SharedTitle } from "../../lib/panelSharedTitle";
import { mountUPlot } from "../../lib/mountUPlot";
import { observeResize } from "../../lib/ownDocument";

export type { MultiPanelStageParams, MultiPanelStageState, SpatialLegendPortal } from "./useMultiPanelStageTypes";

/** The focused stage's uPlot cursor-sync group (all its panels crosshair
 *  together). A background stack window passes its OWN per-window key instead
 *  so N windows' panel sets never cross-sync implicitly (cross-window linking
 *  stays the opt-in item-13 XY feature). */
export const MULTIPANEL_SYNC_KEY = "qz-multipanel";
const GRID_GAP = 8;
/** A statistics panel asks the band plan for no tick or title room of its own: its margins (`STAT_OUTSETS`) shrink with the page scale at `STAT_BAND_K`. */
const STAT_BAND_INFO = { xTick: 0, yTick: 0, xTitleLen: 0, yTitleLen: 0, xTitlePx: 14, yTitlePx: 14, xLines: 1, yLines: 1, bandK: STAT_BAND_K };
/** Stable "no renames" default: a fresh `{}` in the destructuring default
 *  would be referentially new on every render and re-run the render effect
 *  (which depends on `seriesLabels`) for nothing. */
const EMPTY_LABELS: Record<number, string> = {};

export function useMultiPanelStage(params: MultiPanelStageParams): MultiPanelStageState {
  const {
    active,
    datasets,
    composition,
    panelFit = "frames",
    pageSetup,
    yScale,
    xScale,
    xLim,
    yLim,
    xFmt,
    yFmt,
    showGrid,
    showAxisBox, xReversed = false, showLegend,
    titleFont, titleEdit,
    fontSize,
    baseLineWidth,
    defaultTrace,
    refLines,
    seriesStyles, breakSeriesStyles = seriesStyles,
    seriesLabels = EMPTY_LABELS,
    autoSeriesStyles = false,
    excludedDisplay = "hide",
    xKey,
    yKeys,
    y2Keys,
    errKeys,
    hiddenChannels,
    seriesOrder,
    encodedFacets = null, onPanelBox,
    tool,
    theme,
    accent,
    syncKey,
    bg,
    ensureBookData,
  } = params;
  // The union's three faces. Each accessor returns the stored array BY
  // REFERENCE (or null), so these stay valid `useMemo`/effect dependencies.
  const rawSpatialPanels = spatialPanelsOf(composition);
  const facetPanels = facetPanelsOf(composition);
  const breakPanels = breakPanelsOf(composition);
  const hostRef = useRef<HTMLDivElement>(null);
  const plotsRef = useRef<uPlot[]>([]);
  const [spatialPayloads, setSpatialPayloads] = useState<(SpatialFetch | null)[]>([]);
  const [readout, setReadout] = useState<Readout | null>(null);
  const [spatialLegends, setSpatialLegends] = useState<SpatialLegendPortal[]>([]);
  const [pageText, setPageText] = useState<PageTextTarget | null>(null);
  const [statCells, setStatCells] = useState<SpatialStatPortal[]>([]);

  // Spatial panels whose dataset still exists (a removed dataset degrades to
  // dropping that one cell, never a crash).
  const panels = useMemo(
    () => (rawSpatialPanels ?? []).filter((p) => datasets.some((d) => d.id === p.datasetId)),
    [rawSpatialPanels, datasets],
  );
  const spatial = panels.length > 0;
  const grid = useMemo(() => spatialGridSize(panels), [panels]);

  // Paneled x-breaks (gap #21 residual) and facet grid. No precedence guard: the union makes
  // the kinds exclusive and never wraps an EMPTY panel list — a non-null array IS the mode.
  const breakMode = breakPanels !== null;
  const breakHidden = breakMode ? hiddenChannels : null; // break-only, so a hide never rebuilds the other legs
  const facet = facetPanels !== null;
  const facetGrid = useMemo(() => facetGridSize(facetPanels?.length ?? 0), [facetPanels]);
  // The explicit store xLim (a manual override / prior zoom) wins; otherwise
  // the union domain across every facet panel — one shared horizontal scale.
  const facetXLim = useMemo(
    () => (facet ? limOr(drawableLim(xLim, xScale), sharedXDomain(facetPanels!)) : null), // log: a side <= 0 is auto
    [facet, facetPanels, xLim, xScale],
  );
  // Break panels share ONE y-domain instead (each keeps its own x-range) — an
  // honest axis break only elides x, never y.
  const breakYLim = useMemo(
    () => (breakMode ? limOr(drawableLim(yLim, yScale), sharedYDomain(breakPanels!, breakHidden ?? [], yScale !== "linear")) : null),
    [breakMode, breakPanels, yLim, yScale, breakHidden],
  );

  const { payload, styleList, errorBarsList, labelList } = useStackPayload({
    active, spatial, facet, breakMode, yKeys, xKey, y2Keys, seriesOrder, hiddenChannels, yScale, xScale,
    defaultTrace, errKeys, seriesStyles, seriesLabels, ensureBookData,
  });
  // BREAK: each `BreakPanel` carries its OWN `channels` (resolved over its x-slice), projected per panel in `breakPanelRender`.
  useEffect(() => {
    let cancelled = false;
    if (!spatial) {
      // keep the SAME [] reference when already empty: a fresh [] would re-run the build effect on every non-spatial render
      setSpatialPayloads((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    // The panels' own fetches can take seconds on a large imported page: the status bar's busy sign (shown once an
    // operation is older than its 250 ms gate) says so instead of leaving the stage blank and silent.
    void withOp("Loading page…", () => Promise.all(
      panels.map((p) => {
        const ds = datasets.find((d) => d.id === p.datasetId);
        // Each panel owns its OWN dataset (decode-plan #36) — a spatial
        // multi-panel apply can bind several lazy books at once, so every
        // panel's own book needs its own fetch trigger (#38), not just the
        // "active" one.
        if (ds?.pending) ensureBookData(ds.id);
        return ds ? fetchSpatialPanel(p, ds, defaultTrace, excludedDisplay) : Promise.resolve(null);
      }),
    )).then((ps) => {
      if (!cancelled) setSpatialPayloads(ps);
    });
    return () => {
      cancelled = true;
    };
  }, [spatial, panels, datasets, defaultTrace, excludedDisplay, ensureBookData]);

  // The on-demand axis extras (breaks, divide-by, minor ticks ...) and the
  // startup chunks reach every panel too: rebuild once they land.
  const lazyEpoch = useLazyPlotEpoch([xFmt, yFmt, ...spatialPanelFmts(panels)], tool, plotDecorNeeds(Object.values(seriesLabels), payload?.payload, null, startupOverlayCount({ refLines, errorRoles: active?.errorRoles, errKeys }), [...(styleList.length ? styleList : Object.values(seriesStyles)), ...panelSeriesStyles(panels)]));
  useEffect(() => {
    const host = hostRef.current;
    const destroyAll = () => {
      plotsRef.current.forEach((p) => p.destroy());
      plotsRef.current = [];
    };
    if (!host) {
      destroyAll();
      return;
    }

    if (spatial) {
      if (spatialPayloads.length !== panels.length || spatialPayloads.some((p) => !p)) {
        destroyAll();
        setSpatialLegends((prev) => (prev.length === 0 ? prev : []));
        setStatCells((prev) => (prev.length === 0 ? prev : []));
        setPageText(null);
        return;
      }
      const w = host.clientWidth || 600;
      const h = host.clientHeight || 400;
      const ctx: SpatialCellCtx = {
        xFmt, yFmt, showGrid, axisBox: showAxisBox, fontSize, baseLineWidth, defaultTrace, tool,
        onReadout: setReadout, bg, autoSeriesStyles, syncKey, onPanelBox, pageBackground: pageSetup?.background,
      };
      const suppressed = suppressedXIndices(panels);
      let divs: HTMLDivElement[] = [];
      // a statistics panel has no uPlot: `slot[i]` is panel i's place in `plotsRef` (-1 = none)
      const slot: number[] = [];
      const byPanel = () => panels.map((_, i) => (slot[i] >= 0 ? plotsRef.current[slot[i]] : undefined));
      let textLayer: HTMLDivElement | null = null;
      let shared: SharedTitle[] = []; // Y titles drawn once over a group of panels (lib/panelSharedTitle)
      const sharedDrop = new Set<number>();
      const rects: PixelRect[] = [], yTitles: string[] = [];
      // A frame is the PLOT area, axes outside it; the page text layer follows the frames (lib/pageLabels).
      const place = (width: number, height: number, turn = 0) => {
        const frames = placeFramedPanels(width, height, panels, panelFit, pageSetup, divs, byPanel(), bg, plan, fontSize);
        if (frames && textLayer) {
          publishPageFrames(setPageText, textLayer, frames, plan);
          drawSharedTitles(textLayer, shared, frames, byPanel().map((u) => (u ? plotOutsets(u).l : 0)), baseInfo.map((b) => b?.yTitlePx ?? 14), pageInkColor(pageSetup?.background) ?? resolvePlotBg(bg).inkDimColor);
          drawPanelTitles(textLayer, panels, frames, byPanel().map((u, i) => (u ? textOutsets(u, panels[i]) : statOutsets(plan, i))), width, fontSize, plan?.scale ?? 1, pageInkColor(pageSetup?.background, true) ?? resolvePlotBg(bg).inkColor);
        }
        if (frames) placeAgain(panels, byPanel, turn, () => place(width, height, turn + 1));
        return !!frames;
      };
      let plan: BandPlan | null = null;
      const baseInfo: ReturnType<typeof panelBandInfo>[] = []; // each panel's bands at scale 1 (the first build)
      // (Re)build every panel in a `width` x `height` host under band plan `next` (null = the default bands).
      // Item B (PNR.opj Graph11): row gaps vary per pair (0 = a flush shared-x seam), so the grid is placed in explicit pixels (`panelLayout`).
      const build = (next: BandPlan | null, width: number, height: number) => {
        destroyAll();
        host.replaceChildren();
        addPageBackdrop(host, panels, pageSetup, panelFit === "page", width, height);
        divs = [];
        textLayer = newPageTextLayer(host);
        slot.length = 0;
        plan = next;
        const colW = columnWidths(grid.cols, width, GRID_GAP);
        const rowGaps = rowBoundaryGaps(panels, grid.rows, GRID_GAP);
        const rowH = rowHeights(grid.rows, height, rowGaps);
        const colLefts = cumulativeOffsets(colW, GRID_GAP);
        const rowTops = cumulativeOffsets(rowH, rowGaps);
        const decodedRects = spatialPixelRects(panels, width, height, panelFit, pageSetup);
        const legends: SpatialLegendPortal[] = [];
        const stats: SpatialStatPortal[] = [];
        panels.forEach((p, i) => {
          const entry = spatialPayloads[i];
          if (!entry) return;
          const rect = decodedRects?.[i] ?? {
            left: colLefts[p.col], top: rowTops[p.row], width: colW[p.col], height: rowH[p.row],
          };
          rects[i] = rect;
          const div = document.createElement("div");
          div.className = "qzk-spatial-panel";
          placeSpatialPanel(div, rect, !!p.inset, bg);
          divs.push(host.appendChild(div));
          if (p.stat) {
            slot[i] = -1;
            baseInfo[i] = STAT_BAND_INFO;
            stats.push({ key: `${p.datasetId}-${p.sourceFigureIds?.join("-") ?? i}`, target: div, panel: p, bandScale: next?.scale ?? 1, drop: { x: !!((next?.xDrop[i] ?? 0) & DROP_TITLE), y: !!((next?.yDrop[i] ?? 0) & DROP_TITLE) } });
            return;
          }
          slot[i] = plotsRef.current.length;
          const { opts, legendEntries, yTitle } = spatialPanelOpts(p, entry, i, rect, suppressed.has(i), ctx, next, sharedDrop.has(i), !!decodedRects);
          if (!next) baseInfo[i] = panelBandInfo(opts);
          yTitles[i] = yTitle;
          plotsRef.current.push(clampBoxDragToPanel(mountUPlot(opts, entry.payload.data, div), tool));
          if (p.emptyNote) { const o = plotsRef.current[plotsRef.current.length - 1]?.over; (o ?? div).appendChild(spatialEmptyNote(p.emptyNote, o)); }
          if ((legendEntries.length > 0 || p.legendTitle) && p.showLegend !== false) {
            const target = document.createElement("div");
            target.className = "qzk-spatial-legend-layer";
            div.appendChild(target);
            const fs = spatialLegendPx({ fontSize, width: rect.width, height: rect.height, rows: legendEntries.length + (p.legendTitle ? 1 : 0), bandScale: next?.scale, text: p.originText }); // one text rule with the panel's axes
            target.style.setProperty("--lg-fs", `${fs}px`); if (showLegend) reserveAbove(div, p, legendEntries, fs, rect); // room for a shown legend above the frame
            legends.push({
              key: `${p.datasetId}-${p.sourceFigureIds?.join("-") ?? i}`,
              target,
              entries: legendEntries,
              ...(p.legendTitle ? { title: p.legendTitle } : {}),
              ...(p.legendFrameXY ? { frameXY: p.legendFrameXY } : {}), columns: p.legendColumns,
            });
          }
        });
        setSpatialLegends(legends);
        setStatCells(stats);
        linkPanelZoom(byPanel(), panels); // a zoom of a linked panel moves its group
        place(width, height);
      };
      build(null, w, h); onPageRoom(host, () => place(host.clientWidth || w, host.clientHeight || h));
      // The bands as measured at scale 1; a gap that cannot hold them rebuilds every panel at the page's scale.
      const baseOut = byPanel().map((u) => (u ? plotOutsets(u) : STAT_OUTSETS));
      const replan = (width: number, height: number) =>
        framedBandPlanFor(width, height, panels, panelFit, pageSetup, baseOut, baseInfo, suppressed, fontSize);
      const first = replan(w, h);
      // a group is made only where the band plan kept every title it would take over (a dropped title had no room in the gap)
      shared = decideSharedTitles(panels, rects, baseInfo, yTitles).filter((t) => t.drop.every((j) => !((first?.yDrop[j] ?? 0) & DROP_TITLE)));
      shared.forEach((t) => t.drop.forEach((j) => sharedDrop.add(j)));
      if (first || shared.length) build(first, w, h);
      const ro = observeResize(host, () => {
        const width = host.clientWidth || w;
        const height = host.clientHeight || h;
        const want = replan(width, height);
        if (!samePlan(want, plan)) {
          build(want, width, height);
          return;
        }
        const cw = columnWidths(grid.cols, width, GRID_GAP);
        const rg = rowBoundaryGaps(panels, grid.rows, GRID_GAP);
        const rh = rowHeights(grid.rows, height, rg);
        const cl = cumulativeOffsets(cw, GRID_GAP);
        const rt = cumulativeOffsets(rh, rg);
        if (place(width, height)) return;
        panels.forEach((p, idx) => {
          const div = divs[idx];
          const u = slot[idx] >= 0 ? plotsRef.current[slot[idx]] : undefined;
          if (!div || (!u && !p.stat)) return;
          const rect = { left: cl[p.col], top: rt[p.row], width: cw[p.col], height: rh[p.row] };
          placeSpatialPanel(div, rect, !!p.inset, bg);
          u?.setSize({ width: rect.width, height: rect.height });
        });
      });
      return () => {
        ro();
        destroyAll();
      };
    }

    setSpatialLegends((prev) => (prev.length === 0 ? prev : []));
    setStatCells((prev) => (prev.length === 0 ? prev : []));
    setPageText(null);

    if (breakMode) {
      const bPanels = breakPanels ?? [];
      if (bPanels.length === 0) {
        destroyAll();
        return;
      }
      destroyAll();
      host.replaceChildren();
      const box = { w: host.clientWidth || 600, h: host.clientHeight || 400 };
      plotsRef.current = renderBreakPanels(host, {
        panels: bPanels,
        // BUG-014: a break view's only visible label slot is the panel's
        // y-axis label, and its EXPORT carries the rename (and, R1, the styles)
        // — so both belong here as on the facet leg below. Channel-keyed,
        // projected per panel through `BreakPanel.channels`.
        seriesLabels, seriesStyles: breakSeriesStyles, hiddenChannels: breakHidden ?? [], errors: { roles: active?.errorRoles, errKeys }, // bars as the flat plot
        syncKey, yAuto: !drawableLim(yLim, yScale)?.some((v) => v !== null),
        box, onBox: onPanelBox,
        cell: {
          yScale, xScale, yLim: breakYLim, xFmt: withoutLines(xFmt), yFmt: withoutLines(yFmt), showGrid,
          axisBox: showAxisBox, fontSize, baseLineWidth, defaultTrace,
          tool, onReadout: setReadout, bg,
        },
      });
      const ro = observeResize(host, () => resizeBreakPanels(host, plotsRef.current, box));
      return () => {
        ro();
        destroyAll();
      };
    }

    if (facet) {
      const fPanels = encodedFacets?.panels ?? facetPanels ?? [];
      if (fPanels.length === 0) {
        destroyAll();
        return;
      }
      destroyAll();
      host.replaceChildren();
      const box = { w: host.clientWidth || 600, h: host.clientHeight || 400 };
      plotsRef.current = renderFacetGrid(host, {
        panels: fPanels,
        // BUG-014 / FEATURE-001: renames and styles applied per channel, as the flat path and `lib/figureSpecFacets.ts` do.
        seriesLabels, seriesStyles,
        ...(encodedFacets ? { encoded: encodedFacets } : {}),
        grid: facetGrid,
        gap: GRID_GAP,
        syncKey,
        // The plain stack's x-zoom/pan sync idiom: one shared hook for the panel set.
        onSetScale: xZoomSyncHook(() => plotsRef.current),
        box, onBox: onPanelBox,
        cell: {
          yScale, xScale, xLim: facetXLim, xReversed, xFmt: withoutLines(xFmt), yFmt: withoutLines(yFmt), showGrid,
          axisBox: showAxisBox, fontSize, baseLineWidth, defaultTrace, titleFont, axisLabelEdit: titleEdit,
          tool, onReadout: setReadout, bg,
        },
      });
      const ro = observeResize(host, () => resizeFacetGrid(host, plotsRef.current, facetGrid, GRID_GAP, box, titleFont));
      return () => {
        ro();
        destroyAll();
      };
    }

    if (!payload) {
      destroyAll();
      return;
    }
    destroyAll();
    host.replaceChildren();

    const w = host.clientWidth || 600;
    plotsRef.current = renderStackPanels(host, {
      panels: splitPayload(payload.payload),
      // BUG-014 round 4: each stack panel is single-series, so its y-axis
      // label IS that series' legend text — the rename has to reach it or
      // screen and export disagree.
      seriesLabels: labelList,
      seriesStyles: styleList,
      errorBars: errorBarsList, errorSpans: active ? stackErrorSpans(active, xKey, payload.channels) : [], // spans as the flat plot, over the per-series-X view
      syncKey,
      // Propagate an x-zoom on one panel to all the others.
      onSetScale: xZoomSyncHook(() => plotsRef.current),
      onBox: onPanelBox,
      box: { w, h: host.clientHeight || 400 },
      cell: {
        yScale, xScale, xLim: stackXLim(payload.payload, { xLim, xScale, yScale }), xFmt, yFmt, showGrid, axisBox: showAxisBox,
        fontSize, baseLineWidth, defaultTrace, refLines, tool, xReversed, axisLabelEdit: titleEdit,
        onReadout: setReadout, bg,
      },
    });

    const ro = observeResize(host, () => resizeStackPanels(host, plotsRef.current, w));
    return () => {
      ro();
      destroyAll();
    };
  }, [
    spatial,
    spatialPayloads,
    panels,
    grid, showLegend,
    panelFit, // #54: switching fit mode re-lays the spatial grid
    pageSetup, // #54 Stage 2: page dims/aspect change re-lays "page" fit
    breakMode,
    breakPanels,
    breakYLim, yLim, // yLim: whether the shared range is typed or auto (padded)
    facet,
    facetPanels,
    encodedFacets,
    facetGrid,
    facetXLim,
    payload, active, xKey, // active: the stack panels' error spans
    yScale,
    xScale,
    xLim,
    xFmt,
    yFmt,
    showGrid,
    showAxisBox, xReversed,
    titleFont, titleEdit, // the facet panels' titles; the stack's and the grid's axis titles' look
    fontSize,
    baseLineWidth,
    defaultTrace,
    refLines,
    styleList,
    labelList,
    seriesLabels, seriesStyles, breakSeriesStyles, breakHidden, // FEATURE-001: the facet leg reads the channel-keyed map directly
    autoSeriesStyles,
    errorBarsList, errKeys, // errKeys: the break panels' bars
    tool, lazyEpoch, onPanelBox, // lazyEpoch: an on-demand plot part landed
    theme,
    accent,
    // Item 15 additions — constant for the focused stage (MULTIPANEL_SYNC_KEY
    // / undefined) so its rebuild frequency is untouched; stable per
    // background window, where a bg-toggle SHOULD rebuild (item 18).
    syncKey,
    bg,
  ]);

  const hostStyle = panelHostStyle({ spatial, breakMode, facet }, facetGrid, GRID_GAP);

  return { hostRef, hostStyle, readout, tool, spatialLegends, statCells, pageText, plots: plotsRef, stackPayload: payload, spatialPayloads };
}
