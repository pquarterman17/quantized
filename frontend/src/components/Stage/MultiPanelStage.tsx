// Multi-panel plot, four modes sharing one host (all state + the imperative
// uPlot-instance render effect live in `useMultiPanelStage.ts` — this file is
// a thin view, the `useStatStage`/`StatStage.tsx` precedent):
//  1) Plain per-channel stack: each plotted channel of the ACTIVE dataset
//     gets its own vertically-stacked uPlot panel sharing the x-axis.
//     Box-zoom/pan on any panel syncs the x-range to the others (setScale
//     hook), and the cursor crosshair syncs via uPlot's sync group. Only the
//     bottom panel shows x tick labels so the panels align.
//  2) Spatial multi-panel (decode-plan #36): `store.spatialPanels`, set by
//     `applyOriginFigure` when a multi-layer Origin figure's layers all
//     resolve, arranges EACH panel's OWN dataset + channel selection + fixed
//     axis state per the source page's layout (`lib/originPanels.
//     computePanelLayout` for row/col placement; `lib/panelLayout` for the
//     pixel geometry). Panels are independent — no x-sync, since they may
//     plot entirely unrelated datasets/quantities. Each panel also draws its
//     own Origin Y-error whiskers (`lib/errorbars.buildErrorColumns`,
//     item A — a "Y-error"-designated column like PNR.opj's `dSA` used to
//     render as a spurious series). Panels vertically adjacent in the same
//     grid column that share an x-range (item B, PNR.opj Graph11's 8-panel
//     spin-asymmetry figure) sit FLUSH — no gap, every panel still fully
//     boxed (`showAxisBox`) — with x tick values/title shown only on the
//     bottom panel of each such run (`lib/panelLayout.rowBoundaryGaps` /
//     `suppressedXIndices`); an Origin layer's own EXPLICITLY blank x_title
//     renders as no title rather than a synthesized one (see
//     `originFigures.resolveFigurePanels`'s `xAxisLabel` doc).
//  3) Facet grid (gap #21 residual): `store.facetPanels`, set by the
//     `facetByColumn` action, arranges one small-multiples panel per distinct
//     level of a chosen column in a sqrt-balanced CSS grid
//     (`lib/multipanel.facetGridSize`). Unlike spatial panels, every facet
//     panel is a ROW-FILTERED SLICE of the SAME dataset/channels — already
//     materialized as a `PlotPayload` by `lib/facet.facetPayloads`, so this
//     mode needs no fetch — and shares ONE x-domain across all panels
//     (`lib/facet.sharedXDomain`), with box-zoom/pan sync like the plain
//     stack (same idiom, since the x AXIS means the same thing in every
//     panel). Each panel's uPlot `title` shows its facet level. F4.4: the
//     underlying `facetKey` binding is durable (bindings-owned like
//     `groupKey`) even though `composition` itself is an ephemeral cache --
//     `useEffectiveComposition` (`PlotStage.tsx`'s doc) rebuilds it on the
//     fly whenever `composition` is null but `facetKey` isn't, so a facet
//     grid survives a focus switch, a workspace reopen, or a resolved
//     recipe's rebuild. L4 (review round 3): derived ONCE by `PlotStage.tsx`
//     (which needs it anyway for its own mount gate) and passed down as the
//     `composition` prop below — this file never calls the hook itself, so
//     the O(rows) facetPayloads scan the fallback can trigger never runs
//     twice for the one arrangement actually on screen.
//  4) Paneled x-breaks (gap #21 LAST residual): a break `composition`, set by
//     the `breakAtGaps` action (which also commits its ranges to the
//     figure's `plot.axisBreaks.x`, the durable source the export and a
//     reopen use) or rebuilt from those saved ranges, splits ONE series at
//     large x-gaps (`lib/facet.suggestBreaks` or an explicit override) into adjacent
//     panels laid out in a single row (`lib/multipanel.breakPanelWidths`),
//     with a diagonal break-glyph seam between each pair. Unlike facet, break
//     panels each keep their OWN local x-range but share ONE y-domain
//     (`lib/facet.sharedYDomain`) — an honest axis break only elides x.
//  Precedence when more than one is populated (the store keeps them mutually
//  exclusive, but the hook renders defensively): spatial > break > facet >
//  plain stack.
// Self-contained — fetches its own series; overlays/waterfall stay single-view.
//
// This file is the thin FOCUSED-window wrapper (MULTI_PLOT_PLAN item 15): it
// reads the live singleton store fields and feeds them to the parameterized
// `useMultiPanelStage` — a background window feeds ONLY the plain stack mode
// from its own `PlotView` snapshot (`windows/BackgroundAltModes.tsx`).

import "uplot/dist/uPlot.min.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { Composition } from "../../lib/composition";
import { breakPanelsOf, facetPanelsOf, spatialPanelsOf } from "../../lib/composition";
import { plainTextStyles } from "../../lib/facetTextRefusal";
import { useInBar } from "../../lib/barPlacement";
import { usePublishDockClearance } from "./useDockClearance";
import FacetRefusalNote, { facetGridRefusal, NOTE_STRIP, withNoteStrip, withTitleBand } from "./FacetRefusalNote";
import { runExportSpatialPageCommand } from "../../lib/exportPageCommand";
import { canvasLineWidth, resolveTemplate } from "../../lib/plotTemplates";
import { droppedRows } from "../../lib/rowstate";
import { windowedDataset } from "../../lib/rowWindowDataset";
import { canExportSpatialPage } from "../../lib/spatialPageExport";
import { pageInkColor } from "../../lib/pageInk";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { useActiveDataset, useApp } from "../../store/useApp";
import { canvasGroupCol } from "../../lib/plotGroupSplit";
import { useFacetEncoding } from "./useFacetEncoding";
import { useGreyedFacets } from "./useGreyedFacets";
import { useFacetTextStyles } from "./useFacetTextStyles";
import { historyTop, toastWithUndo } from "../../lib/undoToast";
import { useBreakRowStates } from "./useBreakRowStates";
import { usePanelBoxSelect } from "./usePanelBoxSelect";
import { usePanelZoomSteps } from "./usePanelZoomSteps";
import { useBreakSeriesStyles } from "./useBreakSeriesStyles";
import { useFocusedRampedStyles } from "./useSeriesRamp";
import { MULTIPANEL_SYNC_KEY, useMultiPanelStage } from "./useMultiPanelStage";
import { selectFocusedWindowCycles } from "./useStageSeriesCycle";
import SpatialPanelLegend from "./SpatialPanelLegend";
import { lazyRegion } from "../../lib/lazyRegion";
import { titleBandPx } from "../../lib/textFontCss";
import { stackDataset } from "./stackRows";
import PlotRowRangeChip from "./PlotRowRangeChip";
import PanelRowChips from "./PanelRowChips";
import { useSpatialPanelWindows } from "./useSpatialPanelWindows";
import { arrangePanels } from "../../lib/glyphs";
import { arrangeRefusal, placeOfRect } from "../../lib/panelPlace";
import { staticTitleEdit } from "../../lib/staticTitleEdit";
import { panelRangeKey } from "../../lib/panelKey";
import { useFigureDialog } from "../../store/figureDialogs";
import { leaveArrange } from "../../store/panelArrange";
import Icon from "../primitives/Icon";
import { DOWNLOAD, GRID, ROWS, SINGLE, ZOOM_RECT } from "../../lib/glyphPathsPanels";

const PanelFigureText = lazyRegion(() => import("./PanelFigureText"), "Panel text");
const PageTextLayer = lazyRegion(() => import("./PageTextLayer"), "Page labels");
const PanelArrangeLayer = lazyRegion(() => import("./PanelArrangeLayer"), "Arrange panels");
const StatPanelCell = lazyRegion(() => import("./StatPanelCell"), "Statistics panel");
const PanelLayers = lazyRegion(() => import("./PanelLayers"), "Layers");
const AxisGestures = lazyRegion(() => import("./AxisGestures"), "Axis gestures");
const PanelRangeNotice = lazyRegion(() => import("./PanelRangeNotice"), "Plot"); // a fixed axis range with no point inside it, for the whole view

export interface MultiPanelStageProps {
  /** The effective arrangement to render — L4 (review round 3): derived
   *  EXACTLY ONCE, by `PlotStage.tsx` (via `useEffectiveComposition`, which
   *  this component used to also call itself, running the fallback's
   *  O(rows) `facetPayloads` scan a second time for nothing), and passed
   *  down here as a plain prop. This file owns no composition derivation of
   *  its own — `useEffectiveComposition` stays the ONE implementation. */
  composition: Composition | null;
}

export default function MultiPanelStage({ composition }: MultiPanelStageProps) {
  const dockRef = useRef<HTMLDivElement>(null);
  const inBar = useInBar(); // View as and Layout carry these there
  usePublishDockClearance(dockRef); // the plot title starts below the floating toolbar, not under it
  const setStackMode = useApp((s) => s.setStackMode);
  const active = useActiveDataset();
  const datasets = useApp((s) => s.datasets);
  const spatialPanels = spatialPanelsOf(composition);
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const yScale = useApp((s) => s.yScale);
  const xScale = useApp((s) => s.xScale);
  const xLim = useApp((s) => s.xLim);
  const yLim = useApp((s) => s.yLim);
  const xFmt = useApp((s) => s.xFmt);
  const yFmt = useApp((s) => s.yFmt);
  const showGrid = useApp((s) => s.showGrid);
  const showLegend = useApp((s) => s.showLegend);
  const showAxisBox = useApp((s) => s.showAxisBox);
  const xReversed = useApp((s) => s.xReversed);
  const titleFont = useApp((s) => s.titleFont); // the facet panels' titles (`PlotView.titleFont`)
  const titleEdit = staticTitleEdit(useApp((s) => s.axisLabelStyles)); // the axis titles' look on the stack's and the grid's panels (no drag or menu there)
  const plotTitle = useApp((s) => s.plotTitle); // an x-break row or a facet grid draws it above the panels (PanelFigureText)
  const plotTemplate = useApp((s) => s.plotTemplate);
  const defaultLineWidth = useApp((s) => s.defaultLineWidth);
  const defaultTrace = useApp((s) => s.defaultTrace);
  const refLines = useApp((s) => s.refLines);
  const seriesStyles = useApp((s) => s.seriesStyles);
  // BUG-014: the facet grid renders a legend rename verbatim, exactly as
  // the flat plot and the facet EXPORT do.
  const seriesLabels = useApp((s) => s.seriesLabels);
  // P3.3: read here and handed down, never read inside the hook — that file's
  // header keeps it store-free (types only) so a background window can drive it
  // from its own snapshot. Only the SPATIAL mode acts on it; see the param doc.
  const autoSeriesStyles = useApp((s) => s.autoSeriesStyles);
  const rowRange = useApp((s) => s.rowRange); // every arrangement draws only these rows (a spatial one: the panels of this sheet)
  const excludedDisplay = useApp((s) => s.excludedDisplay); // SPATIAL here; the facet grid via `useGreyedFacets`
  const y2Keys = useApp((s) => s.y2Keys);
  const errKeys = useApp((s) => s.errKeys);
  const hiddenChannels = useApp((s) => s.hiddenChannels);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const plotTool = useApp((s) => s.plotTool);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const panelFit = useApp((s) => s.panelFit);
  const setPanelFit = useApp((s) => s.setPanelFit);
  const pageSetup = useApp((s) => s.pageSetup);
  const ensureBookData = useApp((s) => s.ensureBookData);
  const template = resolveTemplate(plotTemplate);
  // Arrange panels: the frames are dragged on the page itself, so the stage lays out by "page" while it is on (the stored fit is not touched)
  const arrangeWhy = arrangeRefusal(spatialPanels);
  const arranging = useFigureDialog((s) => !!s.arrange) && !arrangeWhy;
  useEffect(() => { if (!spatialPanels) leaveArrange(); }, [spatialPanels]);
  useEffect(() => leaveArrange, []);
  // P1.4 residual 3: the focused window's Color / Symbol / Label on its facet grid.
  const facetKey = useApp((s) => s.facetKey);
  const groupKey = useApp((s) => s.groupKey);
  const picks = useApp((s) => s.plotWindows.find((w) => w.id === s.focusedWindowId)?.document?.bindings.encoding);
  const rows = useMemo(() => windowedDataset(active, rowRange), [active, rowRange]); // the sheet's rows the facet and break panels are built from
  const plainStyles = useMemo(() => plainTextStyles(seriesStyles), [seriesStyles]); // a refused grid's plain markers
  const encodedFacets = useFacetEncoding(
    rows, picks, canvasGroupCol(groupKey, y2Keys), y2Keys, facetKey, xKey, yKeys, seriesLabels, plainStyles, // (a split grid refuses text)
    excludedDisplay,
  );
  const shown = useGreyedFacets(composition, rows, facetKey, xKey, excludedDisplay); // F4.2c (a)
  // Item 24: ONE refusal, the predicate the export calls too (`facetTextRefusal`); a refused grid draws plain markers.
  const facetGrid = facetPanelsOf(shown);
  const { refusal: textRefusal, note: textNote } = facetGridRefusal(facetGrid, { split: !!encodedFacets || groupKey !== null, grey: excludedDisplay === "grey" && droppedRows(rows).size > 0 }, seriesStyles); // said on the grid, which has no series to select
  const textFacets = useFacetTextStyles(shown, active, rows, rowRange, xKey, seriesStyles, seriesLabels, textRefusal !== null); // item 24
  const gridStyles = textRefusal === null ? seriesStyles : plainStyles;
  const rampedStyles = useFocusedRampedStyles(active, useApp((s) => s.plotWindows.find((w) => w.id === s.focusedWindowId)?.document)); // G1, as the flat plot
  // S1 (b): an x-break exports as the flat figure, so its panels cycle exactly when that figure does.
  const breakSeriesStyles = useBreakSeriesStyles(
    selectFocusedWindowCycles, composition, rows, { xKey, yKeys, seriesOrder, seriesStyles: rampedStyles },
  );
  const drawn = useBreakRowStates(shown, active, rows, rowRange, xKey, breakSeriesStyles ?? seriesStyles, excludedDisplay === "grey"); // G24: row colours and glyphs on the break panels
  const stackActive = useMemo(() => stackDataset(active, composition === null ? rowRange : null), [active, composition, rowRange]); // the rows the flat plot draws
  // A spatial panel set draws each panel over its OWN sheet: the panels of THIS sheet are cut to the plot's window (P1); a
  // panel of another sheet draws its own window (P2, `PlotView.panelRowRanges`), else all its rows and the chip says so.
  const spatialWin = useSpatialPanelWindows(drawn, spatialPanels, datasets, active?.id ?? null);
  const spatialSheets = spatialWin?.sheets ?? datasets;
  // Item 22: a Select rows box drawn inside one panel (a facet level, a break segment, a page's panel) selects that panel's rows.
  const spatial = spatialPanels && spatialWin ? { panels: spatialPanels, datasets, windows: spatialWin.windows } : null;
  const onPanelBox = usePanelBoxSelect({ composition: shown, view: rows, sheet: active, rowRange, xKey, hiddenChannels, split: !!encodedFacets || groupKey !== null, encoded: encodedFacets?.panels ?? null, spatial });
  const otherSheets = spatialPanels && rowRange ? spatialPanels.some((p, i) => p.datasetId !== active?.id && !spatialWin?.windows[i]?.own) : false;
  const { hostRef, hostStyle, readout, tool, spatialLegends, statCells, pageText, plots, stackPayload, spatialPayloads } = useMultiPanelStage({
    active: stackActive,
    datasets: spatialSheets,
    composition: spatialWin?.composition ?? drawn,
    panelFit: arranging ? "page" : panelFit,
    pageSetup, showLegend,
    yScale,
    xScale,
    xLim,
    yLim,
    xFmt,
    yFmt,
    showGrid,
    showAxisBox,
    xReversed,
    titleFont, titleEdit,
    fontSize: template.fontSize,
    baseLineWidth: canvasLineWidth(plotTemplate, defaultLineWidth),
    defaultTrace,
    refLines,
    seriesStyles: gridStyles,
    breakSeriesStyles,
    seriesLabels,
    autoSeriesStyles,
    excludedDisplay,
    xKey,
    yKeys,
    y2Keys,
    errKeys,
    hiddenChannels,
    seriesOrder,
    encodedFacets: encodedFacets ?? textFacets,
    onPanelBox,
    tool: plotTool,
    theme,
    accent,
    syncKey: MULTIPANEL_SYNC_KEY,
    // bg deliberately omitted (≡ "theme"): the focused stack keeps rendering
    // exactly as before item 15 — see the item-18 note in MULTI_PLOT_PLAN.
    ensureBookData,
  });  usePanelZoomSteps(hostRef, plots);

  // the panels the hook laid out (it drops one whose sheet is gone), in its order: `pageText.frames` index them
  const labelled = (spatialPanelsOf(spatialWin?.composition ?? drawn) ?? []).filter((p) => spatialSheets.some((d) => d.id === p.datasetId));
  const [typingLabel, setTypingLabel] = useState<string | null>(null); // the page label just added, open for typing across the layer rebuild
  const { inkColor, isDark: isDarkBg } = resolvePlotBg();
  const isBreak = !!breakPanelsOf(composition);
  // The plot's layers on their panels (Stage/PanelLayers): the note of what the view leaves out reserves a strip under the panels.
  const [layerNote, setLayerNote] = useState<string | null>(null);
  const [titleBand, setTitleBand] = useState(0); // the figure title as laid out (PanelFigureText)

  return (
    <div className="qzk-stage" onDoubleClick={spatialWin?.onDoubleClick}>
      <div ref={hostRef} style={withTitleBand(layerNote ? { ...hostStyle, bottom: 8 + NOTE_STRIP * (textNote ? 2.5 : 1.5) } : withNoteStrip(hostStyle, textNote), (isBreak || facetGrid) && plotTitle.trim() ? titleBand || titleBandPx(titleFont) : 0)} />
      {((isBreak || facetGrid) && plotTitle.trim()) || (showLegend && (isBreak || facetGrid)) ? (
        <PanelFigureText hostRef={hostRef} composition={drawn} isDarkBg={isDarkBg} inkColor={inkColor} onBand={setTitleBand} />
      ) : null}
      {pageText && labelled.length
        ? createPortal(<PageTextLayer panels={labelled} frames={pageText.frames} target={pageText.target} typing={{ key: typingLabel, set: setTypingLabel }} inkColor={pageInkColor(pageSetup?.background, true) ?? inkColor} fontSize={template.fontSize * pageText.scale} />, pageText.target)
        : null}
      {arranging && pageText && labelled.length
        ? createPortal(
            <PanelArrangeLayer
              panels={labelled}
              frames={pageText.frames}
              keys={(spatialPanels ?? []).flatMap((p, i) => (datasets.some((d) => d.id === p.datasetId) ? [panelRangeKey(p, i)] : []))}
              bases={(spatialPanels ?? []).flatMap((p) => (datasets.some((d) => d.id === p.datasetId) ? [p.pageRect ? placeOfRect(p.pageRect) : undefined] : []))}
              onDone={leaveArrange}
            />,
            pageText.target,
          )
        : null}
      <FacetRefusalNote note={textNote} />
      <AxisGestures plots={plots} mode={spatialPanels ? "spatial" : facetGrid ? "facet" : isBreak ? "break" : "stack"} panelKeys={(spatialPanels ?? []).flatMap((p, i) => (datasets.some((d) => d.id === p.datasetId) ? [panelRangeKey(p, i)] : []))} />
      {!encodedFacets && <PanelRangeNotice composition={spatialWin?.composition ?? drawn} stack={stackPayload?.payload ?? null} stackChannels={stackPayload?.channels ?? []} spatialPanels={spatialPanels ? labelled : null} spatialPayloads={spatialPayloads} defaultTrace={defaultTrace} />}
      <PanelLayers plots={plots} composition={spatialWin?.composition ?? drawn} facetCount={encodedFacets?.panels.length} onNote={setLayerNote} />
      {spatialWin && <PanelRowChips windows={spatialWin.windows} lifted={!!rowRange} panelSheet={(i) => datasets.find((d) => d.id === spatialPanels?.[i]?.datasetId)} />}
      <PlotRowRangeChip alt note={otherSheets ? "panels of other sheets draw every row" : undefined} />
      {statCells.map((c) => {
        const sheet = datasets.find((d) => d.id === c.panel.datasetId);
        return sheet ? createPortal(<StatPanelCell panel={c.panel} dataset={sheet} bandScale={c.bandScale} drop={c.drop} />, c.target, c.key) : null;
      })}
      {showLegend
        ? spatialLegends.map((legend) =>
            createPortal(
              <SpatialPanelLegend
                entries={legend.entries}
                title={legend.title}
                frameXY={legend.frameXY}
                columns={legend.columns}
                isDarkBg={isDarkBg}
                inkColor={inkColor}
              />,
              legend.target,
              legend.key,
            ),
          )
        : null}
      {!inBar && <div ref={dockRef} className="qzk-glass qzk-float-tools">
        <button
          aria-label="Single plot"
          className="qzk-tool-btn active"
          title="Back to a single overlaid plot"
          onClick={() => {
            const wasBreak = composition?.kind === "break";
            setStackMode(false);
            // The layout switch is one undo step; a break is named so a stray click on this button is never silent.
            if (wasBreak) toastWithUndo("removed the axis break", "info", historyTop());
          }}
        >
          <Icon d={SINGLE} />
        </button>
        {/* #54: spatial multi-panel fit — aspect-preserving letterbox vs fill.
            Only shown for a decoded spatial arrangement (the only mode that
            reads panelFit); the plain stack / facet / break modes ignore it. */}
        {spatialPanels && (
          <>
            <button
              aria-label="Fit aspect"
              className={`qzk-tool-btn${panelFit === "frames" ? " active" : ""}`}
              title="Fit: preserve the figure's aspect ratio (letterbox)"
              onClick={() => setPanelFit("frames")}
            >
              <Icon d={ROWS} />
            </button>
            <button
              aria-label="Fill window"
              className={`qzk-tool-btn${panelFit === "window" ? " active" : ""}`}
              title="Fill: stretch the panels to fill the window"
              onClick={() => setPanelFit("window")}
            >
              <Icon d={ZOOM_RECT} />
            </button>
            <button
              aria-label="Arrange panels"
              className={`qzk-tool-btn${arranging ? " active" : ""}`}
              disabled={!!arrangeWhy}
              title={arrangeWhy ?? "Arrange panels: drag and resize the frames; the export places them as shown"}
              onClick={() => useFigureDialog.setState((d) => ({ arrange: !d.arrange }))}
            >
              {arrangePanels}
            </button>
            {/* Page fit only when this window has a page model (#54 Stage 2). */}
            {pageSetup && (
              <button
                aria-label="Page layout"
                className={`qzk-tool-btn${panelFit === "page" ? " active" : ""}`}
                title="Page: place panels at their true page coordinates"
                onClick={() => setPanelFit("page")}
              >
                <Icon d={GRID} />
              </button>
            )}
            {/* #54 residual: export the page at TRUE page coordinates (the
                same decoded pageRect geometry the "page" fit renders on
                screen). Fail-closed like the button above it — omitted
                (never a disabled/greyed button) unless every panel actually
                has a valid page position, so this never silently falls back
                to the grid layout. */}
            {canExportSpatialPage(spatialPanels, pageSetup) && (
              <button
                aria-label="Export page"
                className="qzk-tool-btn"
                title="Export page… (true page coordinates)"
                onClick={() => void runExportSpatialPageCommand(useApp.getState)}
              >
                <Icon d={DOWNLOAD} />
              </button>
            )}
          </>
        )}
      </div>}
      {tool === "cursor" && readout && (
        <div className="qzk-glass qzk-readout">
          <div style={{ color: "var(--text-dim)" }}>x = {readout.x.toPrecision(5)}</div>
          {readout.rows.map((r, i) => (
            <div key={`${r.label}-${i}`} style={{ display: "flex", gap: 6, justifyContent: "space-between" }}>
              <span>{r.label || "y"}</span>
              <span>{r.y.toPrecision(5)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
