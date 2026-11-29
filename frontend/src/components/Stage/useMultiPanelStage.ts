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

import { limOr } from "../../lib/axisLimFields";
import { drawableLim, resolveCanvasLims } from "../../lib/canvasLims";

import {
  breakPanelsOf,
  facetPanelsOf,
  spatialPanelsOf,
} from "../../lib/composition";
import { secondaryAxisFromPanel } from "../../lib/axisspec";
import { stackErrorSpans } from "../../lib/stackErrorSpans";
import { sharedXDomain, sharedYDomain } from "../../lib/facetDomains";
import {
  facetGridSize,
  spatialGridSize,
  spatialCellStyling,
  splitPayload,
  xZoomSyncHook,
} from "../../lib/multipanel";
import {
  columnWidths,
  cumulativeOffsets,
  rowBoundaryGaps,
  rowHeights,
  spatialPixelRects,
  suppressedXIndices,
} from "../../lib/panelLayout";
import { scaleFromLog } from "../../lib/plotview";
import { LINEAR_PATHS, POINTS_PATHS } from "../../lib/uplotPaths";
import { buildOpts } from "../../lib/uplotOpts";
import { frameVarsPlugin } from "../../lib/uplotFrameVars";
import type { Readout } from "../../lib/uplotTools";
import { renderBreakPanels, resizeBreakPanels } from "./breakPanelRender";
import { fetchSpatialPanel, spatialEmptyNote, type SpatialFetch } from "./spatialPanelFetch";
import { renderFacetGrid, resizeFacetGrid } from "./facetGridRender";
import { useStackPayload } from "./useStackPayload";
import { panelHostStyle } from "./panelHostStyle";
import { boxCursor, clampBoxDragToPanel, panelRangeSelect } from "./panelBoxSelect";
import { renderStackPanels, resizeStackPanels } from "./stackPanelRender";
import { plotDecorNeeds, startupOverlayCount, useLazyPlotEpoch } from "./useLazyPlotParts";
import type { MultiPanelStageParams, MultiPanelStageState, SpatialLegendPortal } from "./useMultiPanelStageTypes";

export type { MultiPanelStageParams, MultiPanelStageState, SpatialLegendPortal } from "./useMultiPanelStageTypes";

/** The focused stage's uPlot cursor-sync group (all its panels crosshair
 *  together). A background stack window passes its OWN per-window key instead
 *  so N windows' panel sets never cross-sync implicitly (cross-window linking
 *  stays the opt-in item-13 XY feature). */
export const MULTIPANEL_SYNC_KEY = "qz-multipanel";
const GRID_GAP = 8;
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
    showAxisBox, xReversed = false,
    titleFont,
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
  // BREAK: nothing to project here — each `BreakPanel` carries its OWN
  // `channels` list (resolved over that panel's x-slice, which with a null
  // `yKeys` can differ panel to panel), so `breakPanelRender` projects the
  // channel-keyed map per panel exactly as the facet leg does. Round 4
  // re-derived one list over the WHOLE dataset instead and guarded it with a
  // series-COUNT check, which equal-count/different-membership panels walked
  // straight through (BUG-014 round 5).


  useEffect(() => {
    let cancelled = false;
    if (!spatial) {
      // Functional update that keeps the SAME [] reference when already
      // empty: a fresh `[]` literal here would be referentially unequal to
      // the prior empty state on every non-spatial render, triggering a
      // pointless extra render that re-runs (and re-builds) the uPlot
      // instances in the render effect below (it depends on
      // `spatialPayloads`) a second time on every facet/break/plain-stack
      // mount or mode switch.
      setSpatialPayloads((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    void Promise.all(
      panels.map((p) => {
        const ds = datasets.find((d) => d.id === p.datasetId);
        // Each panel owns its OWN dataset (decode-plan #36) — a spatial
        // multi-panel apply can bind several lazy books at once, so every
        // panel's own book needs its own fetch trigger (#38), not just the
        // "active" one.
        if (ds?.pending) ensureBookData(ds.id);
        return ds ? fetchSpatialPanel(p, ds, defaultTrace, excludedDisplay) : Promise.resolve(null);
      }),
    ).then((ps) => {
      if (!cancelled) setSpatialPayloads(ps);
    });
    return () => {
      cancelled = true;
    };
  }, [spatial, panels, datasets, defaultTrace, excludedDisplay]); // eslint-disable-line react-hooks/exhaustive-deps -- `ensureBookData` deliberately excluded: stable store-action reference, see its param doc above (R9).

  // The on-demand axis extras (breaks, divide-by, minor ticks ...) and the
  // startup chunks reach every panel too: rebuild once they land.
  const lazyEpoch = useLazyPlotEpoch([xFmt, yFmt], tool, plotDecorNeeds(Object.values(seriesLabels), payload?.payload, null, startupOverlayCount({ refLines, errorRoles: active?.errorRoles, errKeys }), styleList.length ? styleList : Object.values(seriesStyles)));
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
        return;
      }
      destroyAll();
      host.replaceChildren();
      const w = host.clientWidth || 600;
      const h = host.clientHeight || 400;
      // Item B (decode-plan #36 residual, PNR.opj Graph11): row boundaries
      // vary per-pair (0 = flush shared-x "wall" seam, GRID_GAP otherwise) —
      // CSS Grid's `gap` is one uniform value, so the grid switched to
      // explicit pixel placement (`panelLayout`'s column/row math +
      // cumulative offsets) instead of `gridTemplateRows`/`gridTemplateColumns`
      // auto-sizing. Columns stay uniformly spaced (unchanged).
      const colW = columnWidths(grid.cols, w, GRID_GAP);
      const rowGaps = rowBoundaryGaps(panels, grid.rows, GRID_GAP);
      const rowH = rowHeights(grid.rows, h, rowGaps);
      const colLefts = cumulativeOffsets(colW, GRID_GAP);
      const rowTops = cumulativeOffsets(rowH, rowGaps);
      const decodedRects = spatialPixelRects(panels, w, h, panelFit, pageSetup);
      const suppressed = suppressedXIndices(panels);
      const divs: HTMLDivElement[] = [];
      const legends: SpatialLegendPortal[] = [];
      panels.forEach((p, i) => {
        const entry = spatialPayloads[i];
        if (!entry) return;
        const { payload: pp, errorBars, errorSpans } = entry;
        const rect = decodedRects?.[i] ?? {
          left: colLefts[p.col], top: rowTops[p.row], width: colW[p.col], height: rowH[p.row],
        };
        const div = document.createElement("div");
        div.className = "qzk-spatial-panel";
        div.style.position = "absolute";
        div.style.left = `${rect.left}px`;
        div.style.top = `${rect.top}px`;
        div.style.width = `${rect.width}px`;
        div.style.height = `${rect.height}px`;
        divs.push(host.appendChild(div));
        // Item A: styles/labels line up with the SAME hidden-filtered channel
        // order the payload was fetched in (`spatialPlottedChannels`), not
        // the raw `p.yKeys` (which still includes a dropped error column).
        const { cellStyles, cellLabels, cellCycle, legendEntries } = spatialCellStyling(p, autoSeriesStyles);
        const opts = buildOpts(pp, {
          width: rect.width,
          height: rect.height,
          // This panel's axis type is Origin's own decoded boolean (no
          // reciprocal concept — SpatialPanel stays log-only) — bridge via
          // scaleFromLog (MAIN #12 back-compat helper), same as the
          // single-plot Origin-apply path in store/useApp.ts.
          yScale: scaleFromLog(p.yLog),
          xScale: scaleFromLog(p.xLog),
          xLim: p.xLim,
          yLim: p.yLim,
          xStep: p.xStep,
          yStep: p.yStep,
          thinFixedSteps: true,
          // This panel's OWN merged y2 overlay, when one was paired in (decode-plan #36 residual) —
          // mirrors the single-plot double-Y apply's y2Lim/y2Scale/y2Step/y2AxisLabel, scoped to this cell.
          y2Lim: p.y2Lim ?? null,
          // #54 pass B: the y2Log -> AxisScale bridge lives in the shared
          // adapter (lib/axisspec.secondaryAxisFromPanel), so this render
          // path and the page-export path convert a decoded panel the SAME
          // way instead of each spelling out `scaleFromLog` themselves.
          y2Scale: secondaryAxisFromPanel(p).scale,
          y2Step: p.y2Step ?? null,
          y2AxisLabel: p.y2AxisLabel,
          xFmt: { ...xFmt, ...p.fmt?.x }, // + this layer's own "Divide by" (SpatialPanel.fmt)
          yFmt: { ...yFmt, ...p.fmt?.y },
          y2Fmt: p.fmt?.y2 ? { ...yFmt, ...p.fmt.y2 } : undefined,
          showGrid,
          axisBox: showAxisBox,
          fontSize,
          baseLineWidth,
          defaultTrace,
          tool,
          onRangeSelect: panelRangeSelect(onPanelBox, "spatial", i, pp),
          onReadout: setReadout,
          seriesStyles: cellStyles,
          seriesCycle: cellCycle,
          seriesLabels: cellLabels,
          // Item A (PNR.opj Book14 Graph11 repro): draw whiskers for this
          // panel's Y-error-designated columns instead of the multi-panel
          // path silently rendering them (or, pre-fix, nothing at all).
          errorBars, errorSpans,
          // Item B: faithful per-layer x title (null = Origin decoded an
          // explicitly blank title — force blank, never synthesize).
          xAxisLabel: p.xAxisLabel,
          yAxisLabel: p.yAxisLabel,
          // Each panel's OWN layer's floating text (fix #5 — a multi-panel
          // apply used to drop every layer's annotations).
          annotations: p.annotations,
          // Already-decoded Rect* bands, scoped to this layer's own data
          // coordinates. The shared plugin draws them behind grid/data.
          regionShades: p.regionShades,
          bg,
          linearPaths: LINEAR_PATHS,
          pointsPaths: POINTS_PATHS,
        });
        opts.cursor = boxCursor(opts, tool, { key: syncKey }); // a Select rows box belongs to its own panel
        // Only a panel that actually owns decoded legend content needs the
        // frame-variable bridge. Keeping it conditional leaves every other
        // spatial uPlot's plugin set byte-for-byte unchanged.
        if (legendEntries.length > 0 || p.legendTitle) {
          opts.plugins = [...(opts.plugins ?? []), frameVarsPlugin(".qzk-spatial-panel")];
        }
        // Item B: blank x tick values + title on every panel with a flush
        // shared-x neighbor directly below it (only the run's bottom panel
        // keeps them) — same idiom the plain per-channel stack mode already
        // uses for its own bottom-panel-only x labels.
        if (suppressed.has(i) && opts.axes?.[0]) {
          opts.axes[0] = { ...opts.axes[0], label: undefined, values: (_u, splits) => splits.map(() => "") };
        }
        plotsRef.current.push(clampBoxDragToPanel(new uPlot(opts, pp.data, div), tool));
        if (p.emptyNote) div.appendChild(spatialEmptyNote(p.emptyNote));
        if (legendEntries.length > 0 || p.legendTitle) {
          const target = document.createElement("div");
          target.className = "qzk-spatial-legend-layer";
          div.appendChild(target);
          legends.push({
            key: `${p.datasetId}-${p.sourceFigureIds?.join("-") ?? i}`,
            target,
            entries: legendEntries,
            ...(p.legendTitle ? { title: p.legendTitle } : {}),
            ...(p.legendFrameXY ? { frameXY: p.legendFrameXY } : {}),
          });
        }
      });
      setSpatialLegends(legends);
      const ro = new ResizeObserver(() => {
        const width = host.clientWidth || w;
        const height = host.clientHeight || h;
        const cw = columnWidths(grid.cols, width, GRID_GAP);
        const rg = rowBoundaryGaps(panels, grid.rows, GRID_GAP);
        const rh = rowHeights(grid.rows, height, rg);
        const cl = cumulativeOffsets(cw, GRID_GAP);
        const rt = cumulativeOffsets(rh, rg);
        const resizedRects = spatialPixelRects(panels, width, height, panelFit, pageSetup);
        panels.forEach((p, idx) => {
          const div = divs[idx];
          const u = plotsRef.current[idx];
          if (!div || !u) return;
          const rect = resizedRects?.[idx] ?? {
            left: cl[p.col], top: rt[p.row], width: cw[p.col], height: rh[p.row],
          };
          div.style.left = `${rect.left}px`;
          div.style.top = `${rect.top}px`;
          div.style.width = `${rect.width}px`;
          div.style.height = `${rect.height}px`;
          u.setSize({ width: rect.width, height: rect.height });
        });
      });
      ro.observe(host);
      return () => {
        ro.disconnect();
        destroyAll();
      };
    }

    setSpatialLegends((prev) => (prev.length === 0 ? prev : []));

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
          yScale, xScale, yLim: breakYLim, xFmt, yFmt, showGrid,
          axisBox: showAxisBox, fontSize, baseLineWidth, defaultTrace,
          tool, onReadout: setReadout, bg,
        },
      });
      const ro = new ResizeObserver(() => resizeBreakPanels(host, plotsRef.current, box));
      ro.observe(host);
      return () => {
        ro.disconnect();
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
          yScale, xScale, xLim: facetXLim, xReversed, xFmt, yFmt, showGrid,
          axisBox: showAxisBox, fontSize, baseLineWidth, defaultTrace, titleFont,
          tool, onReadout: setReadout, bg,
        },
      });
      const ro = new ResizeObserver(() => resizeFacetGrid(host, plotsRef.current, facetGrid, GRID_GAP, box, titleFont));
      ro.observe(host);
      return () => {
        ro.disconnect();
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
        yScale, xScale, xLim: resolveCanvasLims(payload.payload, { xLim, xScale, yScale }).x.range, xFmt, yFmt, showGrid, axisBox: showAxisBox,
        fontSize, baseLineWidth, defaultTrace, refLines, tool, xReversed,
        onReadout: setReadout, bg,
      },
    });

    const ro = new ResizeObserver(() => resizeStackPanels(host, plotsRef.current, w));
    ro.observe(host);
    return () => {
      ro.disconnect();
      destroyAll();
    };
  }, [
    spatial,
    spatialPayloads,
    panels,
    grid,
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
    titleFont, // the facet panels' titles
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

  return { hostRef, hostStyle, readout, tool, spatialLegends };
}
