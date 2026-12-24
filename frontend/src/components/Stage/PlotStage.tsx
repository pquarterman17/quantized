// The hero canvas: the focused-window composition over the render core
// (PlotViewport) — reads the ~40 singleton plot-view fields from the store,
// runs the fetch/compose pipeline (usePlotPayload), and renders the toolbar /
// legend / readouts / context menu chrome around the uPlot instance.
// Re-styles on theme/accent change; resizes to its container.
// (MULTI_PLOT_PLAN #1 / ORGANIZATION #10: the uPlot lifecycle and fetch+compose
// pipeline live in PlotViewport.tsx / usePlotPayload.ts; this is the thin wrapper.)

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type uPlot from "uplot";

import type { Measurement } from "../../lib/measure";
import type { RegionStats } from "../../lib/regionStats";
import type { Dataset } from "../../lib/types";
import { canvasLineWidth, resolveTemplate } from "../../lib/plotTemplates";
import { useStageSeriesCycle } from "./useStageSeriesCycle";
import { useFocusedRampedStyles } from "./useSeriesRamp";
import { useDrawnRefLines, useFitPreviewPayload, useRefLineMove, useStageOverlays } from "./useStageOverlays";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { useFocusedWindowChrome } from "./useFocusedWindowChrome";
import { usePointLabelLayout } from "./usePointLabelLayout";
import { LINEAR_PATHS, POINTS_PATHS, STEPPED_MID_PATHS, STEPPED_PATHS, STEPPED_PATHS_PRE } from "../../lib/uplotPaths";
import { windowSyncKey, windowYSyncKey } from "../../lib/windowsync";
import type { Readout } from "../../lib/uplotTools";
import { useActiveDataset, useApp } from "../../store/useApp";
import { lazyRegion } from "../../lib/lazyRegion"; import { useInBar } from "../../lib/barPlacement";
import { getPlots2Mode, subscribePlots2Mode } from "../../lib/plots2Mode";
import AxisDropZones from "./AxisDropZones";
import PlotStageMenus from "./PlotStageMenus";
import PlotStageOverlays from "./PlotStageOverlays";
import PlotViewport from "./PlotViewport";
import { useAnnotationEdit } from "./useAnnotationEdit";

// E-c1 bundle pass (MapStage precedent): stat/multi-panel are runtime-conditional.
const MultiPanelStage = lazyRegion(() => import("./MultiPanelStage"), "Plot");
const StatStage = lazyRegion(() => import("./StatStage"), "Plot");
// plans/BUNDLE_HEADROOM.md slice 3: polar is the third such alternate mode (the Plot
// menu's polar toggle). UX-003 fixed: lazyRegion gives it an error boundary + retry.
const PolarStage = lazyRegion(() => import("./PolarStage"), "Plot");
const Plots2Stage = lazyRegion(() => import("../workshops/plots2/Plots2Stage"), "Plot"); // G15 plots
import { useAxisLabelEdit } from "./useAxisLabelEdit";
import { useAxisDrop } from "./useAxisDrop";
import { multiPanelShowing, useEffectiveComposition } from "./useEffectiveComposition";
import { useGadgetChip } from "./useGadgetChip";
import { useLogAxisNotice } from "./useLogAxisNotice";
import { useLiveSnapshotPublish } from "./useLiveSnapshotPublish";
import { usePlotPayload } from "./usePlotPayload";
import { usePlotStageActions } from "./usePlotStageActions";
import { shapeToolBlock, useShapeDraw } from "./useShapeDraw";
import { useShapeEdit } from "./useShapeEdit";
import { useStageContextMenu } from "./useStageContextMenu";
import { useStageMultiY } from "./useMultiY"; import { useExtraCat } from "./useExtraCat"; import { useTopPlan } from "./useTopAff"; import { categoryXTrace } from "../../lib/categoryXTrace";
export type PlotStageProps = { activeDataset?: Dataset | null; rowSelection?: { datasetId: string; rows: number[] } | null; onRowsSelected?: (rows: number[]) => void };
export default function PlotStage({ activeDataset, rowSelection, onRowsSelected }: PlotStageProps = {}) {
  const liveActive = useActiveDataset(), focusedDocument = useApp((s) => s.plotWindows.find((w) => w.id === s.focusedWindowId)?.document);
  const storeSelection = useApp((s) => s.selection);
  const active = activeDataset === undefined ? liveActive : activeDataset;
  const displaySelection = rowSelection === undefined ? storeSelection : rowSelection;
  const yScale = useApp((s) => s.yScale);
  const xScale = useApp((s) => s.xScale);
  const xLim = useApp((s) => s.xLim);
  const yLim = useApp((s) => s.yLim);
  const recordView = useApp((s) => s.recordView);
  const xStep = useApp((s) => s.xStep);
  const yStep = useApp((s) => s.yStep);
  const xFmt = useApp((s) => s.xFmt);
  const yFmt = useApp((s) => s.yFmt);
  const y2Fmt = useApp((s) => s.y2Fmt), extraCat = useExtraCat();
  const plotTitle = useApp((s) => s.plotTitle);
  const titleFont = useApp((s) => s.titleFont);
  const xAxisLabel = useApp((s) => s.xAxisLabel);
  const yAxisLabel = useApp((s) => s.yAxisLabel);
  const y2AxisLabel = useApp((s) => s.y2AxisLabel);
  const showGrid = useApp((s) => s.showGrid);
  const showLegend = useApp((s) => s.showLegend);
  const plotTemplate = useApp((s) => s.plotTemplate);
  const showAxisBox = useApp((s) => s.showAxisBox), xReversed = useApp((s) => s.xReversed), exchangeXY = useApp((s) => s.exchangeXY), waterfallFill = useApp((s) => s.waterfallFill), plotFrame = useApp((s) => s.plotFrame);
  // Plot defaults from Preferences (apply when no per-series override / template).
  const defaultTrace = useApp((s) => s.defaultTrace);
  const defaultLineWidth = useApp((s) => s.defaultLineWidth);
  const wheelZoom = useApp((s) => s.wheelZoom);
  const refLines = useDrawnRefLines(useApp((s) => s.refLines), active?.id);
  const moveRefLine = useRefLineMove();
  const annotations = useApp((s) => s.annotations);
  const shapes = useApp((s) => s.shapes);
  const regionShades = useApp((s) => s.regionShades);
  const overlays = useApp((s) => s.overlays);
  const seriesStyles = useFocusedRampedStyles(active, focusedDocument); // + the graph's colour gradient (gap audit 4 G1)
  const seriesLabels = useApp((s) => s.seriesLabels);
  const waterfall = useApp((s) => s.waterfall);
  const waterfallDx = useApp((s) => s.waterfallDx); // Origin's waterfall X step
  const rowRange = useApp((s) => s.rowRange); // draw only these worksheet rows (lib/plotRowWindow.ts)
  const excludedDisplay = useApp((s) => s.excludedDisplay);
  const xKey = useApp((s) => s.xKey);
  const groupKey = useApp((s) => s.groupKey);
  const yKeys = useApp((s) => s.yKeys);
  const y2Keys = useApp((s) => s.y2Keys);
  const y2Lim = useApp((s) => s.y2Lim), y2Scale = useApp((s) => s.y2Scale), y2Step = useApp((s) => s.y2Step);
  const errKeys = useApp((s) => s.errKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const hiddenChannels = useApp((s) => s.hiddenChannels);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  // Items 18 / 13: the focused window's background and link groups (useFocusedWindowChrome).
  const { bg: winBg, linkGroup: winLinkGroup, linkYGroup: winLinkYGroup } = useFocusedWindowChrome();
  const { axesBg, inkColor, isDark: isDarkBg } = resolvePlotBg(winBg);
  const focusedBindings = focusedDocument?.bindings;
  const pointLabelLayout = usePointLabelLayout(active, displaySelection, focusedBindings?.encoding); // gap audit 8
  const tool = useApp((s) => s.plotTool);
  // MAIN #18: pointer-mode annotation select/drag/resize/edit/menu bridge.
  const { bridge: annotationEdit, menu: annotationMenu, closeMenu: closeAnnotationMenu } = useAnnotationEdit(tool);
  const { bridge: axisLabelEdit, menu: axisLabelMenu, closeMenu: closeAxisLabelMenu } = useAxisLabelEdit(tool);
  // MAIN #27: pointer-mode shape select/move/reshape/menu bridge + the
  // drag-to-draw-a-new-shape mode bridge.
  const { bridge: shapeEdit, menu: shapeMenu, closeMenu: closeShapeMenu } = useShapeEdit(tool);
  const { shapeDraw } = useShapeDraw((kind) => shapeToolBlock(!!plots2 && !!active, polarMode && !!active, statMode && !!active && useApp.getState().statPicks, multiPanelShowing(composition, stackMode, plotted.length), kind));
  const integral = useApp((s) => s.integral);
  const fwhmResult = useApp((s) => s.fwhmResult);
  const setIntegral = useApp((s) => s.setIntegral);
  const setFwhmResult = useApp((s) => s.setFwhmResult);
  const setQfitRoi = useApp((s) => s.setQfitRoi);
  const setGadgetCursors = useApp((s) => s.setGadgetCursors);
  const gadgetMode = useApp((s) => s.gadgetMode);
  const gadget = useGadgetChip();
  const onAxisDrop = useAxisDrop();
  // stack/inset/polar values gate the alternate render modes here; their toggle
  // setters live in PlotToolbar, which owns the tool dock.
  const stackMode = useApp((s) => s.stackMode);
  // The panel arrangement (#54 pass A): a spatial/facet/break arrangement is
  // its own explicit-intent gate (0/1 plotted channels can still show one).
  // Durable-fallback-aware (F4.4 K1, BUG-012) -- see useEffectiveComposition's
  // doc; also fed to MultiPanelStage as a prop below (L4 -- one derivation,
  // not two) and to the snapshot publish, which asks the SAME
  // `multiPanelShowing` predicate this file's mount gate below does.
  const composition = useEffectiveComposition(active);
  const insetMode = useApp((s) => s.insetMode);
  const polarMode = useApp((s) => s.polarMode);
  const plots2 = useSyncExternalStore(subscribePlots2Mode, getPlots2Mode);
  const statMode = useApp((s) => s.statMode);
  const [fitOverlay, peakOverlay, baselineOverlay, derivOverlay] = useStageOverlays();
  // Peak-workshop click-on-plot editing — Peak analyzer or the simpler Peaks
  // panel owns this legacy-named bridge while its edit mode is live.
  const peakWizardEdit = useApp((s) => s.peakWizardEdit);
  // Anchor-point baseline editing (GOTO #2) — non-null only while the
  // Baseline workshop's "Anchor points" method is live (useBaseline's bridge).
  const baselineAnchorEdit = useApp((s) => s.baselineAnchorEdit);
  const plotRef = useRef<uPlot | null>(null), insetTop = useInBar() ? undefined : 60; // the toolbar floats over the plot only outside the Action bar
  const [readout, setReadout] = useState<Readout | null>(null);
  const [measurement, setMeasurement] = useState<Measurement | null>(null);
  const [statsSel, setStatsSel] = useState<RegionStats | null>(null);

  const {
    payload,
    payloadDatasetId,
    displayPayload: shownPayload, // + the Curve Fit initial-guess preview, then Y3+ axis tags just below (useMultiY)
    plotted,
    styleList,
    labelList, legendLabels, // P1.4: an encoded render's finished legend text (usePlotPayload)
    errorBars,
    errorSpans,
    colorByColumns,
    hidden, topLeftOut,
  } = usePlotPayload({
    active,
    yScale,
    xScale,
    y2Scale,
    xKey,
    xCategory: xFmt.category,
    yCategory: yFmt.category, y2Category: !!y2Fmt?.category, extraCat,
    yKeys,
    groupKey,
    y2Keys,
    seriesOrder,
    seriesStyles,
    seriesLabels,
    errKeys,
    documentErrors: focusedBindings?.errors,
    encoding: focusedBindings?.encoding,
    hiddenChannels,
    waterfall,
    waterfallDx,
    rowRange,
    excludedDisplay,
    fitOverlay,
    baselineOverlay,
    peakOverlay,
    derivOverlay,
    selection: displaySelection,
    defaultTrace,
    // P3.4 zoom-refetch residual: the committed X window; a zoom/pan on a server-decimated
    // payload triggers a windowed re-fetch (see usePlotPayload's own doc).
    xLim, topPlan: useTopPlan(),
  });
  const { payload: displayPayload, axes: yAxesShown } = useStageMultiY(useFitPreviewPayload(shownPayload, active?.id ?? null, plotted), plotted, { yScale, yFmt, groupKey, y2Keys, hiddenChannels, active, multiPanel: multiPanelShowing(composition, stackMode, plotted.length), picks: focusedBindings?.encoding });
  useLogAxisNotice(displayPayload, plotted, { xScale, yScale, y2Scale, y2Keys }); const catTrace = categoryXTrace(defaultTrace, active?.data, xKey); // a repeated text category X: symbols only

  // Right-click state (menu position + the gesture-cancel-then-open handler)
  // lives in useStageContextMenu — kept PlotStage at its line-ceiling pin
  // while making room for ToolHud; see that file's header for why a live
  // drag no longer silently swallows the click. Called here (unconditionally,
  // before the alternate-render-mode early returns below) per the Rules of
  // Hooks — NOT down by those returns, where the old inline `menu` useState
  // never had to worry about it.
  const { menu, setMenu, onStageContextMenu } = useStageContextMenu(displayPayload);

  // The ruler is pinned to the active dataset's data coords, so clear it when we
  // leave measure mode or switch datasets (the uPlot rebuild already drops the
  // drawn segment; this resets the React-side readout). Leaving the gadget
  // (qfit) tool clears its ROI/cursors/chip/overlays too — unlike ∫/∩, none of
  // the gadget modes persist across tool switches (Escape does the same via
  // the chip's dismiss).
  useEffect(() => {
    setMeasurement(null);
    setStatsSel(null);
    if (tool !== "qfit") useApp.getState().clearQfit();
  }, [tool, active]);

  // ORIGIN_FILE_DECODE_PLAN #38: the active dataset may still be a lazy Origin
  // book (its `data` is just a small preview) — fetch its full data the
  // moment it's actually shown here. No-op if it isn't pending, or a fetch
  // for it is already in flight (ensureBookData is single-flight).
  useEffect(() => {
    if (active?.pending) useApp.getState().ensureBookData(active.id);
  }, [active?.id, active?.pending]);

  // (One-per-line -> wrapped: P3.3 needed two prop lines in the JSX below and
  // this file is on the 400-line component ceiling. Ten names: + onLimCrossed.)
  const { resetView, smartScale, savePng, copyData, copyFigure, copyFigureSvg, snapshot, onRegionSelect, onRangeSelect, onLasso, onPick, onLimCrossed } =
    usePlotStageActions(plotRef, displayPayload, active, onRowsSelected, plotted);

  // Item 11 / MAIN #27 offset: the live-snapshot publish (see
  // useLiveSnapshotPublish's header).
  // P3.3 auto dash/marker cycle — the canvas half of its ONE opt-in pair (the
  // export half is `figureSpecStage.buildStageFigureSpec`, same gate). See its doc.
  const seriesCycle = useStageSeriesCycle(plotted.length);

  useLiveSnapshotPublish({
    active,
    polarMode,
    statMode,
    stackMode,
    plottedCount: plotted.length,
    composition,
    payload,
    payloadDatasetId,
    displayPayload,
    styleList,
    labelList,
    errorBars,
    plotted,
    colorByColumns,
    hidden,
    seriesCycle,
  });

  // Alternate render modes (each self-contained; polar wins, then stats, then stack).
  if (plots2 && active) return <Plots2Stage kind={plots2} />;
  if (polarMode && active) return <PolarStage />;
  if (statMode && active) return <StatStage />;
  if (multiPanelShowing(composition, stackMode, plotted.length))
    return <MultiPanelStage composition={composition} />; // L4: prop, not re-derived

  return (
    <AxisDropZones
      className={`qzk-stage tool-${tool}`}
      // "theme" (the default — no override on this window) omits the style
      // prop entirely, so the sole-maximized-window default path stays
      // byte-identical to pre-item-18 markup (decision #6's migration
      // guarantee); only an explicit "light"/"dark" pin renders an inline
      // background, painting over the `--axes-bg` the CSS class supplies.
      style={winBg && winBg !== "theme" ? { background: axesBg } : undefined}
      onContextMenu={onStageContextMenu}
      onAxisDrop={onAxisDrop}
    >
      <PlotViewport
        plotRef={plotRef}
        displayPayload={displayPayload}
        theme={theme}
        accent={accent}
        insetTop={insetTop}
        frameVars // publish the plot-frame rect for the frame-anchored legend (decode #52)
        bg={winBg}
        syncKey={windowSyncKey(winLinkGroup)} ySyncKey={windowYSyncKey(winLinkYGroup)}
        yScale={yScale}
        xScale={xScale}
        xLim={xLim} yLim={yLim} onLimCrossed={onLimCrossed}
        xStep={xStep}
        yStep={yStep}
        y2Lim={y2Lim} y2Scale={y2Scale} y2Step={y2Step} yAxes={yAxesShown}
        xFmt={xFmt}
        yFmt={yFmt} y2Fmt={y2Fmt}
        showGrid={showGrid}
        axisBox={showAxisBox} xReversed={xReversed} exchangeXY={exchangeXY} waterfallFill={waterfallFill} plotFrame={plotFrame}
        fontSize={resolveTemplate(plotTemplate).fontSize}
        // A publication template sets its own line width; the "screen" default
        // defers to the user's Preferences default line width.
        baseLineWidth={canvasLineWidth(plotTemplate, defaultLineWidth)}
        defaultTrace={catTrace}
        steppedPaths={STEPPED_PATHS}
        steppedPathsPre={STEPPED_PATHS_PRE}
        steppedPathsMid={STEPPED_MID_PATHS}
        linearPaths={LINEAR_PATHS}
        pointsPaths={POINTS_PATHS}
        wheelZoom={wheelZoom}
        onViewChange={(before, after) => recordView(before, after)}
        title={plotTitle}
        titleFont={titleFont}
        xAxisLabel={xAxisLabel}
        yAxisLabel={yAxisLabel}
        y2AxisLabel={y2AxisLabel}
        refLines={refLines}
        onRefLineMove={moveRefLine}
        annotations={annotations}
        annotationEdit={annotationEdit}
        axisLabelEdit={axisLabelEdit}
        shapes={shapes}
        shapeEdit={shapeEdit}
        shapeDraw={shapeDraw}
        regionShades={regionShades}
        overlays={overlays}
        pointLabelLayout={pointLabelLayout}
        seriesStyles={styleList}
        seriesCycle={seriesCycle}
        plotted={plotted}
        seriesLabels={labelList}
        errorBars={errorBars}
        errorSpans={errorSpans}
        colorByColumns={colorByColumns}
        hidden={hidden}
        tool={tool}
        onReadout={setReadout}
        onRegionSelect={onRegionSelect}
        onRangeSelect={onRangeSelect} onLasso={onLasso} onPick={onPick}
        onMeasure={setMeasurement}
        onStats={setStatsSel}
        integral={integral}
        fwhmResult={fwhmResult}
        onIntegrate={setIntegral}
        onFwhm={setFwhmResult}
        // Read imperatively (not a reactive dependency in PlotViewport) — the
        // plugin's own instance-local state tracks live drag moves between
        // rebuilds; this only seeds a FRESH instance after some OTHER dep
        // triggers one (e.g. a debounced fit landing). Keeping qfitRoi/
        // gadgetCursors off PlotViewport's dependency list avoids rebuilding
        // the whole plot (and orphaning the plugin's in-flight drag
        // listeners) on every ROI/cursor move.
        qfitRoi={useApp.getState().qfitRoi}
        onRoiChange={setQfitRoi}
        gadgetMode={gadgetMode}
        gadgetCursors={useApp.getState().gadgetCursors}
        onCursorsChange={setGadgetCursors}
        peakWizardEdit={peakWizardEdit}
        anchorEdit={baselineAnchorEdit}
      />
      <PlotStageMenus
        menu={menu}
        onCloseMenu={() => setMenu(null)}
        displayPayload={displayPayload}
        plotRef={plotRef}
        plotted={plotted}
        hidden={hidden}
        actions={{ resetView, smartScale, savePng, copyData, copyFigure, copyFigureSvg, snapshot }}
        annotationMenu={annotationMenu}
        onCloseAnnotationMenu={closeAnnotationMenu}
        axisLabelMenu={axisLabelMenu}
        onCloseAxisLabelMenu={closeAxisLabelMenu}
        shapeMenu={shapeMenu}
        onCloseShapeMenu={closeShapeMenu}
      />

      <PlotStageOverlays
        displayPayload={displayPayload} plotRef={plotRef} topLeftOut={topLeftOut} errorInk={errorBars.size + errorSpans.size > 0}
        active={active}
        tool={tool}
        insetMode={insetMode}
        showLegend={showLegend}
        styleList={styleList}
        legendLabels={legendLabels}
        seriesCycle={seriesCycle}
        plotted={plotted}
        hidden={hidden}
        colorByColumns={colorByColumns}
        isDarkBg={isDarkBg}
        inkColor={inkColor}
        defaultTrace={catTrace}
        actions={{ resetView, smartScale, savePng, copyData, copyFigure, copyFigureSvg, snapshot }}
        readout={readout}
        measurement={measurement}
        stats={statsSel}
        integral={integral}
        fwhm={fwhmResult}
        onClearIntegral={() => setIntegral(null)}
        onClearFwhm={() => setFwhmResult(null)}
        gadget={gadget}
      />
    </AxisDropZones>
  );
}
