// The BACKGROUND (unfocused) plot window's content (MULTI_PLOT_PLAN item 4,
// Key Decision 2): live data driven by the window's OWN `PlotView` snapshot
// rather than the live singleton store fields — and with NO interactive tool
// plugins (no toolbar/readouts/context menu either — a background window is
// a plain live preview). Gap audit 2 #3: it DOES draw the view's shapes and
// a read-only legend (`BackgroundLegend`), because both are part of how the
// graph looks — focus must not change that. `PlotWindowFrame`'s capture-phase
// pointerdown handler focuses the window (which snapshot-swaps it to a
// `PlotStage` in the next render) before any drag gesture could reach this
// component, so it never needs its own pointerdown handling.
//
// Item 15: this file is the render-MODE dispatcher. The view's mode flags
// pick the content, with the exact precedence PlotStage's focused
// early-returns use (polar > stat > stack > plain XY) — so a window whose
// snapshot carries `polarMode`/`statMode`/`stackMode` shows that mode even
// while unfocused, fed from its OWN view while the singletons hold whatever
// the focused window is doing. SPATIAL stays transient SINGLETON state
// (focused-only, no durable binding to rebuild from) — a background stack
// window is always the plain per-channel stack for it. FACET is different
// (F4.4 review round L2): `facetKey` is bindings-owned (this window's OWN
// `view.facetKey`, not the live singleton), so a background window derives
// its OWN facet grid straight from it instead of silently degrading to a
// plain plot the moment it loses focus — the "a window silently changing
// appearance on focus move" dishonest-preview class this review flagged. An
// x-axis BREAK is bindings-owned in exactly the same way since BUG-012 (this
// window's OWN `document.plot.axisBreaks.x`), so both are derived here
// through the one shared `lib/facet.durableComposition` — precedence and all
// — and mounted through the one shared `multiPanelShowing` predicate the
// focused `PlotStage` asks (BUG-012 review F5).
// Cross-window link groups (item 13; the Y link, gap audit 4 G19) stay
// XY-only: the `linkGroup` (X range + cursor) and `linkYGroup` (primary Y
// range) props are threaded into the XY path's viewport ONLY, never into the alternate mode
// cores (a stack window's panels sync among THEMSELVES via a per-window key
// — see `BackgroundAltModes.tsx`).
//
// Row exclusion/filter still apply (via the shared usePlotPayload → the #50/
// #53 `lib/rowstate` chokepoint — and `analysisData` inside the stat mode),
// so N windows on the same dataset all reflect a live exclusion toggle
// together — the item-4 row-state proof, extended per-mode by the item-15
// tests.

import { useEffect, useMemo, useRef } from "react";
import type uPlot from "uplot";

import type { ErrorBinding } from "../../lib/errorRoles";
import { durableComposition } from "../../lib/facet";
import { useWindowedSheet } from "../../lib/rowWindowLoader";
import type { FigureDocument } from "../../lib/figureDocument";
import { fitFromDocument } from "../../lib/figureOverlays";
import { frozenFigureDataset } from "../../lib/frozenFigureDataset";
import { effectiveChannels } from "../../lib/plotdata";
import type { PlotBg, PlotView } from "../../lib/plotview";
import { canvasLineWidth, resolveTemplate } from "../../lib/plotTemplates";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { waterfallRowRank, waterfallStaggeredRows } from "../../lib/waterfallOffset";
import type { Dataset } from "../../lib/types";
import { LINEAR_PATHS, POINTS_PATHS, STEPPED_MID_PATHS, STEPPED_PATHS, STEPPED_PATHS_PRE } from "../../lib/uplotPaths";
import { windowSyncKey, windowYSyncKey } from "../../lib/windowsync";
import { lazyRegion } from "../../lib/lazyRegion";
import { useApp } from "../../store/useApp";
import { staticTitleEdit } from "../../lib/staticTitleEdit";
import PlotViewport from "../Stage/PlotViewport";
import { useMultiY } from "../Stage/useMultiY";
import { useExtraCatOf } from "../Stage/useExtraCat";
import { multiPanelShowing } from "../Stage/useEffectiveComposition";
import { usePlotPayload } from "../Stage/usePlotPayload";
import { useWindowSeriesCycle } from "../Stage/useStageSeriesCycle";
import { useRampedStyles } from "../Stage/useSeriesRamp";
import { figureRowsForSourceRows, resolveStatisticalFigureLink } from "../../lib/statisticalFigureLink";
import {
  BackgroundPolarWindow,
  BackgroundStackWindow,
  BackgroundStatWindow,
} from "./BackgroundAltModes";
import BackgroundLegend from "./BackgroundLegend";
import { topXPlan } from "../../lib/topXCurves";

const InsetPlot = lazyRegion(() => import("../Stage/InsetPlot"), "Inset");
const RangeHiddenNotice = lazyRegion(() => import("../Stage/RangeHiddenNotice"), "Plot");
const GraphLayers = lazyRegion(() => import("../Stage/GraphLayers"), "Inset");

export interface BackgroundPlotWindowProps {
  /** The window's bound dataset (null = unbound, or its dataset was removed
   *  — MULTI_PLOT_PLAN decision #4's "empty state", never force-closed). */
  dataset: Dataset | null;
  view: PlotView;
  /** This window's background override (item 18) — undefined defaults to
   *  "theme" (today's always-dark canvas), matching a window record that
   *  predates the field (`sanitizePlotWindows` also defaults it the same
   *  way for a persisted `.dwk`). */
  bg?: PlotBg;
  /** This window's cross-window link group (item 13) — null/undefined =
   *  unlinked. A LINKED background window still participates in cursor +
   *  x-range sync (that's the whole point: compare it against the focused
   *  window point-by-point); it stays non-interactive otherwise. XY-only —
   *  see the module doc. */
  linkGroup?: number | null;
  /** Gap audit 4 G19: the window's Y link group. */
  linkYGroup?: number | null;
  /** This window's own canonical `FigureDocument` (G4, Sol review round),
   *  undefined for a plain (non-editable-figure) window. Threaded into
   *  `usePlotPayload` as `documentErrors` in the plain-XY path ONLY (below)
   *  so a G4 figure's figure-scoped rich error bindings (asymmetric / X-
   *  error) keep rendering identically whether the window is focused
   *  (`PlotStage`, which reads the SAME `document.bindings.errors`) or not
   *  — the visible figure must not depend on focus state. */
  document?: FigureDocument;
  /** This window's id: its magnifier inset writes its edits back to it. */
  windowId?: string;
}

export default function BackgroundPlotWindow({
  dataset,
  view,
  bg,
  linkGroup,
  linkYGroup,
  document,
  windowId,
}: BackgroundPlotWindowProps) {
  const frozen = useMemo(() => frozenFigureDataset(document), [document]);
  const renderDataset = frozen ?? dataset;
  // L2: derived unconditionally (before the `!dataset` early return) so this
  // component's hook order never varies across renders — `dataset` can flip
  // null/non-null across renders of the SAME mounted instance (its dataset
  // removed/restored), and React requires every render to call the same
  // hooks in the same order regardless of which branch below actually runs.
  // Cheap when there's nothing to derive: `durableComposition` short-circuits
  // before scanning any rows unless BOTH a dataset and a facetKey (or a saved
  // break range) are present -- the `facetKey == null` and `!breaks?.length`
  // guards in `lib/facet.ts`. Pinned there by "no break: does not touch the
  // dataset's analysis view at all", because the break guard was briefly lost
  // in a refactor and this comment silently became false for every plain XY
  // figure in every background window (round 3, finding 2).
  // The view's row window narrows the sheet the panels are built from (lib/rowWindowDataset), as the focused stage's.
  const windowed = useWindowedSheet(renderDataset, view.rowRange);
  // The window's own spatial page (an Origin graph window), kept when it lost focus: the one arrangement no binding
  // rebuilds. Ignored once the window shows another sheet (`lib/windowArrangement.ts`).
  const kept = useApp((s) => (windowId ? s.windowArrangements[windowId] : undefined));
  const page = kept && kept.datasetId === dataset?.id ? kept.composition : null;
  const composition = useMemo(
    () => page ?? durableComposition(windowed, view.facetKey, document?.plot.axisBreaks.x, view.xKey, view.yKeys),
    [page, windowed, view.facetKey, document?.plot.axisBreaks.x, view.xKey, view.yKeys],
  );
  if (!renderDataset) {
    return (
      <div
        className="qzk-ds-meta"
        style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}
      >
        No dataset — drag one onto this window, or focus it and pick from the Library
      </div>
    );
  }
  // Item 15 mode dispatch — the same precedence as PlotStage's focused
  // early-returns (polar wins, then stats, then stack). The stack gate IS
  // PlotStage's: the shared `multiPanelShowing` predicate, so a background
  // window and the focused one cannot disagree about whether an arrangement
  // mounts (BUG-012 review F5 — before this, the gate was a local restatement
  // that had no break clause, so a workspace reopened with several break
  // figures drew the break in the focused window and one continuous line in
  // every other one: BUG-012's original symptom, per window).
  if (view.polarMode) return <BackgroundPolarWindow dataset={renderDataset} view={view} />;
  if (view.statMode) return <BackgroundStatWindow dataset={renderDataset} view={view} />;
  if (
    multiPanelShowing(
      composition,
      view.stackMode,
      effectiveChannels(renderDataset.data, view.yKeys, view.xKey, renderDataset.channelRoles, view.seriesOrder).length,
    )
  )
    return (
      <BackgroundStackWindow
        dataset={renderDataset} view={view} bg={bg} composition={composition} encoding={document?.bindings.encoding}
        document={document}
      />
    );
  return (
    <BackgroundXYWindow dataset={renderDataset} view={view} bg={bg} linkGroup={linkGroup} linkYGroup={linkYGroup} document={document} windowId={windowId} />
  );
}

/** The plain-XY background content (items 4/13/18): the SAME
 *  `usePlotPayload` → `PlotViewport` pipeline the focused window uses, fed by
 *  the window's own view; overlays forced null (Key Decision 2).
 *
 *  Sol review round (G4): this path used to compute `usePlotPayload`'s
 *  `errorSpans` (the hook always returns it) but never READ it — only the
 *  legacy `errorBars` (symmetric-Y-only, from `view.errKeys`) ever reached
 *  `PlotViewport`. That is a PRE-EXISTING gap, not new to G4: it already
 *  meant an ordinary dataset's rich `errorRoles` (asymmetric / X-error
 *  pairs) rendered on the FOCUSED window (`PlotStage`, MAIN #36) but
 *  silently vanished the moment that same window lost focus. Fixed here by
 *  actually consuming `errorSpans` (below) AND threading this window's own
 *  `document.bindings.errors` through as `documentErrors` — the SAME
 *  authoritative-source rule `PlotStage` applies (see `usePlotPayload.ts`'s
 *  own doc), so a G4 figure's rich bindings render identically focused or
 *  not, and an ordinary rich-`errorRoles` window (never document-backed) is
 *  unaffected — `documentErrors` is simply undefined for it. */
function BackgroundXYWindow({
  dataset,
  view,
  bg,
  linkGroup,
  linkYGroup,
  document,
  windowId,
}: BackgroundPlotWindowProps & { dataset: Dataset }) {
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  // Linked windows always include an unfocused one, drawn here: it starts the
  // guard that unlinks a window whose scale kind changes (lib/windowLinkX.ts).
  // Kept in this lazy chunk rather than the eager PlotViewport.
  useEffect(() => {
    if (linkGroup != null || linkYGroup != null) void import("../../lib/windowLinkX").then((m) => m.ensureLinkGuard(), () => undefined);
  }, [linkGroup, linkYGroup]);
  const defaultTrace = useApp((s) => s.defaultTrace);
  const defaultLineWidth = useApp((s) => s.defaultLineWidth);
  const excludedDisplay = useApp((s) => s.excludedDisplay);
  const selection = useApp((s) => s.selection);
  const datasets = useApp((s) => s.datasets);
  const plotRef = useRef<uPlot | null>(null);
  const documentErrors: readonly ErrorBinding[] | undefined = document?.bindings.errors;
  const statisticalLink = useMemo(
    () => resolveStatisticalFigureLink(document, datasets, dataset.id),
    [dataset.id, datasets, document],
  );
  const displaySelection = useMemo(() => statisticalLink && selection?.datasetId === statisticalLink.sourceId
    ? { datasetId: statisticalLink.figureDatasetId, rows: figureRowsForSourceRows(statisticalLink, selection.rows) }
    : selection, [selection, statisticalLink]);

  const staleFits = useApp((s) => s.staleFits);
  const savedFit = useMemo(
    () => (document?.data.mode === "live" && !staleFits.includes(dataset.id) ? fitFromDocument(document.overlays, dataset) : null),
    [document, dataset, staleFits],
  );
  const rampedStyles = useRampedStyles(view, dataset, document);
  const extraCat = useExtraCatOf(view.yAxes, view.yAxisOf);
  const { displayPayload: basePayload, plotted, styleList, labelList, legendLabels, errorBars, errorSpans, colorByColumns, hidden } =
    usePlotPayload({
      active: dataset,
      yScale: view.yScale,
      xScale: view.xScale,
      y2Scale: view.y2Scale,
      xKey: view.xKey,
      topPlan: topXPlan(view),
      xCategory: view.xFmt.category,
      yCategory: view.yFmt.category,
      y2Category: !!view.y2Fmt?.category,
      extraCat,
      yKeys: view.yKeys,
      groupKey: view.groupKey,
      y2Keys: view.y2Keys,
      seriesOrder: view.seriesOrder,
      seriesStyles: rampedStyles, // + the window's colour gradient (gap audit 4 G1)
      seriesLabels: view.seriesLabels,
      errKeys: view.errKeys,
      documentErrors,
      encoding: document?.bindings.encoding, // P1.4: focus is not a styling input
      hiddenChannels: view.hiddenChannels,
      waterfall: view.waterfall,
      waterfallDx: view.waterfallDx,
      rowRange: view.rowRange,
      excludedDisplay,
      // Tool overlays are focused-window-only (decision #2) — a background
      // window never shows a baseline/peak/derivative preview. Its FIGURE's
      // saved fit (gap audit 5 lane C) is figure content: drawn here as its
      // Figure Page panel and exports draw it (review #6).
      fitOverlay: savedFit,
      baselineOverlay: null,
      peakOverlay: null,
      derivOverlay: null,
      // A background source plot should show the same shared worksheet brush;
      // a frozen statistical result maps that brush onto its saved rows.
      selection: displaySelection,
      defaultTrace,
    });

  // P3.3 (`lib/seriesStyleCycle.ts`): the SAME opt-in the focused Stage makes,
  // from THIS window's own view and document. A background window is a live
  // preview tiled beside the focused one for side-by-side comparison, so focus
  // must not decide how a series looks: before this, series 2 and 3 were dashed
  // in the focused window and solid in the one next to it, and clicking either
  // one swapped them — the "window silently changing appearance on focus move"
  // class this file's header names. It is export-backed for the same reason:
  // this window's own publication export (`buildStageFigureSpec`, reached the
  // moment it is focused) cycles these exact positions.
  const seriesCycle = useWindowSeriesCycle(view, document, plotted.length);
  // Y3+ axes (gap audit 4 G11): the focused window's gates, from this window's own view.
  const picks = document?.bindings.encoding;
  const multiY = useMemo(() => ({ ...view, picks, active: dataset, multiPanel: false }), [view, picks, dataset]);
  const { payload: displayPayload, axes: yAxesShown } = useMultiY(basePayload, plotted, multiY, false);
  const { inkColor, isDark: isDarkBg } = resolvePlotBg(bg);

  // `.qzk-bg-stage` is the host the frame-vars plugin publishes the plot
  // frame on (`frameVars` below), so a frame-anchored or "auto" legend sits
  // where the focused window's does.
  return (
    <div className="qzk-bg-stage">
      <PlotViewport
        plotRef={plotRef}
        displayPayload={displayPayload}
        theme={theme}
        accent={accent}
        yScale={view.yScale}
        xScale={view.xScale}
        xLim={view.xLim}
        yLim={view.yLim}
        xStep={view.xStep}
        yStep={view.yStep}
        y2Lim={view.y2Lim}
        y2Scale={view.y2Scale}
        y2Step={view.y2Step} yAxes={yAxesShown}
        xFmt={view.xFmt}
        yFmt={view.yFmt}
        showGrid={view.showGrid}
        axisBox={view.showAxisBox}
        xReversed={view.xReversed}
        exchangeXY={view.exchangeXY}
        waterfallFill={view.waterfallFill}
        plotFrame={view.plotFrame}
        axisLabelEdit={staticTitleEdit(view.axisLabelStyles, view.axisLabelOffsets)}
        fontSize={resolveTemplate(view.plotTemplate).fontSize}
        baseLineWidth={canvasLineWidth(view.plotTemplate, defaultLineWidth)}
        defaultTrace={defaultTrace}
        steppedPaths={STEPPED_PATHS}
        steppedPathsPre={STEPPED_PATHS_PRE}
        steppedPathsMid={STEPPED_MID_PATHS}
        linearPaths={LINEAR_PATHS}
        pointsPaths={POINTS_PATHS}
        // No wheel-zoom / on-plot tools until the window is focused (decision 2).
        wheelZoom={false}
        title={view.plotTitle}
        titleFont={view.titleFont}
        xAxisLabel={view.xAxisLabel}
        yAxisLabel={view.yAxisLabel}
        y2AxisLabel={view.y2AxisLabel}
        refLines={view.refLines}
        annotations={view.annotations}
        regionShades={view.regionShades}
        overlays={view.overlays}
        shapes={view.shapes}
        frameVars={view.showLegend}
        seriesStyles={styleList}
        seriesCycle={seriesCycle}
        plotted={plotted}
        seriesLabels={labelList}
        errorBars={errorBars}
        errorSpans={errorSpans}
        colorByColumns={colorByColumns}
        hidden={hidden}
        tool="zoom"
        onReadout={() => {}}
        peakWizardEdit={null}
        anchorEdit={null}
        bg={bg}
        syncKey={windowSyncKey(linkGroup)}
        ySyncKey={windowYSyncKey(linkYGroup)}
      />
      {/* Item 15: the magnifier inset is part of the view (`insetMode` ∈
          PlotView), so a background window carrying it keeps showing it —
          previously it was silently dropped while unfocused. Its own drag-
          zoom/move/resize/close edit THIS window's view (`windowId`); the
          frame leaves a press on it to the inset (Stage/InsetPlot.tsx). */}
      {displayPayload && <RangeHiddenNotice payload={displayPayload} styles={styleList} defaultTrace={defaultTrace} moreInk={errorBars.size + errorSpans.size > 0} view={view} windowId={windowId} />}
      {view.insetMode && displayPayload && (
        <InsetPlot
          payload={displayPayload} styleList={styleList} seriesCycle={seriesCycle} view={view} windowId={windowId}
          plotRef={plotRef} hidden={hidden}
        />
      )}
      {displayPayload && view.showLegend && (
        <BackgroundLegend
          dataset={dataset} view={view} series={displayPayload.series} styleList={styleList} labels={legendLabels}
          seriesCycle={seriesCycle} plotted={plotted} hidden={hidden} colorByColumns={colorByColumns}
          isDarkBg={isDarkBg} inkColor={inkColor} defaultTrace={defaultTrace}
          staggeredRows={waterfallStaggeredRows(displayPayload)} rowShift={waterfallRowRank(displayPayload)} windowId={windowId}
        />
      )}
      {view.layers?.length > 0 && displayPayload && <GraphLayers plotRef={plotRef} view={view} windowId={windowId} bg={bg} />}
    </div>
  );
}
