// The background (unfocused) window's ALTERNATE render modes (MULTI_PLOT_PLAN
// item 15): polar / statistics / per-channel stack, fed from the window's OWN
// `PlotView` snapshot instead of the live singleton store fields — the same
// contract `BackgroundPlotWindow`'s XY path has had since item 4, extended to
// the mode flags the view already carried. Each component here is a thin
// store-connected wrapper (theme/accent + the lazy-book fetch action) around
// a props-driven core (`PolarStageCore` / `StatStagePlot`+`useStatStage` /
// `useMultiPanelStage`), mirroring how the focused `PolarStage`/`StatStage`/
// `MultiPanelStage` wrap the very same cores.
//
// Non-interactive by construction (Key Decision 2): no mode toolbars, no
// pickers, no tool plugins — `PlotWindowFrame`'s capture-phase pointerdown
// focuses the window before any interaction could land here.
//
// Row state matches each mode's FOCUSED path exactly (so N windows on one
// dataset stay mutually consistent): stat reads through
// `lib/rowstate.analysisData` (inside `useStatStage`); polar and the plain
// stack read the dataset raw, exactly as their focused counterparts do, and all
// three narrow it to the view's row window (`PlotView.rowRange`).
//
// The stat picks (box/violin/…, group/value columns, …) are the window's own
// `PlotView.statPicks`, so a background stat window shows the plot it was
// left on — minus a facet pick: it draws one flat panel, never a facet grid.

import { staticTitleEdit } from "../../lib/staticTitleEdit";
import { useId, useMemo } from "react";
import { createPortal } from "react-dom";

import type { Composition } from "../../lib/composition";
import { withTextGroupChannels } from "../../lib/groupableColumns";
import type { FigureDocument } from "../../lib/figureDocument";
import type { FigureEncoding } from "../../lib/figureEncoding";
import { canvasGroupCol } from "../../lib/plotGroupSplit";
import { canvasLineWidth, resolveTemplate } from "../../lib/plotTemplates";
import type { PlotBg, PlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { polarLegendRows } from "../../lib/polarLegend";
import BackgroundLegend from "./BackgroundLegend";
import PolarStageCore from "../Stage/PolarStageCore";
import RadarStageCore from "../Stage/RadarStageCore";
import SmithStageCore from "../Stage/SmithStageCore";
import StatStagePlot from "../Stage/StatStagePlot";
import { useBreakSeriesStyles, useWindowCycles } from "../Stage/useBreakSeriesStyles";
import { useRampedStyles } from "../Stage/useSeriesRamp";
import { useFacetEncoding } from "../Stage/useFacetEncoding";
import { useGreyedFacets } from "../Stage/useGreyedFacets";
import { windowedDataset } from "../../lib/rowWindowDataset";
import { stackDataset } from "../Stage/stackRows";
import FacetRefusalNote, { facetGridRefusal, withNoteStrip } from "../Stage/FacetRefusalNote";
import { facetPanelsOf, spatialPanelsOf } from "../../lib/composition";
import { windowSpatialSheets } from "../../lib/panelRowRanges";
import { resolvePlotBg } from "../../lib/uplotOpts";
import SpatialPanelLegend from "../Stage/SpatialPanelLegend";
import { droppedRows } from "../../lib/rowstate";
import { plainTextStyles } from "../../lib/facetTextRefusal";
import { useMultiPanelStage } from "../Stage/useMultiPanelStage";
import { useStatStage } from "../Stage/useStatStage";
import { requestStatFigureMenu } from "../Stage/useStatFigureMenu";

export interface BackgroundModeProps {
  dataset: Dataset;
  view: PlotView;
}

/** Polar mode from the window's own view (focused twin: `PolarStage`). */
export function BackgroundPolarWindow({ dataset, view }: BackgroundModeProps) {
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const text = useMemo(() => ({ title: view.plotTitle, titleFont: view.titleFont, captionStyle: view.axisLabelStyles.x }), [view.plotTitle, view.titleFont, view.axisLabelStyles.x]);
  if (view.chart?.kind === "smith") {
    return <SmithStageCore dataset={dataset} yKeys={view.yKeys} seriesStyles={view.seriesStyles} seriesLabels={view.seriesLabels} showGrid={view.showGrid} showLegend={view.showLegend} chart={view.chart} title={view.plotTitle} rowRange={view.rowRange} theme={theme} accent={accent} />;
  }
  if (view.chart?.kind === "radar") {
    return (
      <RadarStageCore
        dataset={dataset}
        yKeys={view.yKeys}
        seriesStyles={view.seriesStyles}
        seriesLabels={view.seriesLabels}
        showGrid={view.showGrid}
        showLegend={view.showLegend}
        chart={view.chart}
        title={view.plotTitle}
        rowRange={view.rowRange}
        theme={theme}
        accent={accent}
      />
    );
  }
  const legend = view.showLegend ? polarLegendRows(dataset, view.yKeys, view.seriesStyles) : null;
  const { inkColor, isDark } = resolvePlotBg();
  return (
    <div className="qzk-bg-stage">
      <PolarStageCore
        dataset={dataset}
        yKeys={view.yKeys}
        seriesStyles={view.seriesStyles}
        showGrid={view.showGrid}
        options={view.polar}
        rowRange={view.rowRange}
        text={text}
        theme={theme}
        accent={accent}
      />
      {legend && <BackgroundLegend dataset={dataset} view={view} {...legend} isDarkBg={isDark} inkColor={inkColor} staggeredRows={0} polar />}
    </div>
  );
}

// A stable no-op: a background window never carries a Graph Builder seed
// (seeding targets the FOCUSED stage), and a stable reference keeps
// useStatStage's seed effect from re-running per render.
const noSeedConsumed = () => {};

/** Statistics mode from the window's own view (focused twin: `StatStage`,
 *  minus its mode/column toolbar — see the module doc). */
export function BackgroundStatWindow({ dataset: storeDataset, view }: BackgroundModeProps) {
  const dataset = useMemo(() => withTextGroupChannels(storeDataset), [storeDataset]);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const saved = view.statPicks;
  const picks = useMemo(() => (saved.cols ? { ...saved, cols: { ...saved.cols, facet: null } } : saved), [saved]);
  const st = useStatStage({
    active: dataset,
    yKeys: view.yKeys,
    xKey: view.xKey,
    seriesOrder: view.seriesOrder,
    errKeys: view.errKeys,
    seed: null,
    onSeedConsumed: noSeedConsumed,
    hideEmptyLevels: view.statHideEmptyLevels,
    showGroupN: view.statShowGroupN,
    seriesLabels: view.seriesLabels,
    marks: view.statMarks,
    picks,
    yBreaks: view.yFmt.breaks,
    rowRange: view.rowRange,
    axes: view,
  });
  return (
    <>
      {/* The focused stage's plot shell (no facets, no selection link), so
          the P2.6 error-bar footnote rides the background window too. */}
      <StatStagePlot draw={st.draw} drawFacets={null} theme={theme} accent={accent} sel={null} right={0} errorNote={st.errorNote} onPointerDown={(e) => e.button === 2 && requestStatFigureMenu()} showLegend={view.showLegend} title={view.plotTitle} legendFont={view.legendFont} legendLook={view.legendLook} />
      {st.error && (
        <div
          className="qzk-ds-meta"
          style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}
        >
          {st.error}
        </div>
      )}
      {/* P2.6 box 2: the background window draws the same decorated axis as
          the focused stage, so it carries the same notice — one compact,
          ellipsized line (the caveat leads it), the breakdown on hover. */}
      {(st.note || st.groupNotice) && (
        <div
          className="qzk-glass qzk-readout"
          data-testid="bg-stat-group-notice"
          title={st.groupNotice?.detail}
          style={{ maxWidth: "90%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        >
          {[st.note, st.groupNotice?.line].filter(Boolean).join(" · ")}
        </div>
      )}
    </>
  );
}

// A background window draws a SPATIAL page only from its own kept arrangement
// (`lib/windowArrangement.ts`, passed in as `composition`); the sheets that page
// reads are then the store's. FACET and x-break arrangements are derived from the
// window's own bindings (`BackgroundPlotWindow.tsx`'s dispatcher) and never read
// `datasets`. Stable empty otherwise, so the hook's spatial-lookup effects don't
// see a fresh reference every render.
const NO_DATASETS: Dataset[] = [];

export interface BackgroundStackWindowProps extends BackgroundModeProps {
  bg?: PlotBg;
  /** L2: this window's OWN durable arrangement, derived by the caller
   *  (`BackgroundPlotWindow.tsx`) from its `view.facetKey` and — since
   *  BUG-012 review F5 — its `document.plot.axisBreaks.x` — null renders
   *  the plain per-channel stack, same as before this field existed. */
  composition?: Composition | null;
  /** P1.4 residual 3: the window's document encodings, drawn on its facet grid. */
  encoding?: FigureEncoding;
  /** The window's document — decides whether its x-break panels cycle (S1 b). */
  document?: FigureDocument;
}

/** Per-channel stack (or, with a facet binding or saved x-breaks, that
 *  arrangement) from the window's own view (focused twin: `MultiPanelStage`,
 *  which can additionally show the SPATIAL arrangement — that one stays
 *  focused-only, see the module doc). */
export function BackgroundStackWindow({ dataset, view, bg, composition = null, encoding, document }: BackgroundStackWindowProps) {
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const ensureBookData = useApp((s) => s.ensureBookData);
  const defaultLineWidth = useApp((s) => s.defaultLineWidth);
  const defaultTrace = useApp((s) => s.defaultTrace);
  const template = resolveTemplate(view.plotTemplate);
  // Per-window sync key: this window's panels crosshair/x-zoom together, but
  // never with the focused stage's panels or another window's (cross-window
  // linking stays item 13's opt-in XY feature — deliberately NOT wired here).
  const instanceId = useId();
  // F4.2c (a): the app-wide "Excluded rows" mode greys the facet grid here too.
  const excludedDisplay = useApp((s) => s.excludedDisplay);
  const rows = useMemo(() => windowedDataset(dataset, view.rowRange), [dataset, view.rowRange]); // the sheet's rows the panels are built from
  const encodedFacets = useFacetEncoding(
    rows, encoding, canvasGroupCol(view.groupKey, view.y2Keys), view.y2Keys, view.facetKey,
    view.xKey, view.yKeys, view.seriesLabels, view.seriesStyles, excludedDisplay,
  );
  const shown = useGreyedFacets(composition, rows, view.facetKey, view.xKey, excludedDisplay);
  // The focused stage's ONE refusal (`facetGridRefusal`), same inputs: a refused grid draws plain markers and says so.
  const { refusal, note } = facetGridRefusal(facetPanelsOf(shown), { split: !!encodedFacets || view.groupKey !== null, grey: excludedDisplay === "grey" && droppedRows(rows).size > 0 }, view.seriesStyles);
  const gridStyles = useMemo(() => (refusal === null ? view.seriesStyles : plainTextStyles(view.seriesStyles)), [refusal, view.seriesStyles]);
  const rampedStyles = useRampedStyles(view, dataset, document); // G1: the gradient, as the flat plot
  const breakSeriesStyles = useBreakSeriesStyles(useWindowCycles(view, document), composition, rows, { ...view, seriesStyles: rampedStyles });
  const stackActive = useMemo(() => stackDataset(dataset, composition === null ? view.rowRange : null), [dataset, composition, view.rowRange]); // the rows the flat plot draws
  // A kept spatial page draws each panel over its own sheet, with the page's own row windows (the focused stage's
  // `useSpatialPanelWindows`, from this window's view instead of the live fields).
  const spatialPanels = spatialPanelsOf(composition);
  const sheets = useApp((s) => (spatialPanels ? s.datasets : NO_DATASETS));
  const autoSeriesStyles = useApp((s) => s.autoSeriesStyles);
  const spatialWin = useMemo(
    () => (spatialPanels ? windowSpatialSheets(composition, spatialPanels, sheets, { rowRange: view.rowRange, panelRowRanges: view.panelRowRanges, panelViews: view.panelViews, activeId: dataset.id }) : null),
    [composition, spatialPanels, sheets, view.rowRange, view.panelRowRanges, view.panelViews, dataset.id],
  );
  const { hostRef, hostStyle, spatialLegends } = useMultiPanelStage({
    showLegend: view.showLegend, // a hidden legend reserves no room here either
    active: stackActive,
    datasets: spatialWin?.sheets ?? NO_DATASETS,
    composition: spatialWin?.composition ?? shown,
    panelFit: view.panelFit,
    pageSetup: view.pageSetup,
    autoSeriesStyles,
    excludedDisplay,
    yScale: view.yScale,
    xScale: view.xScale,
    xLim: view.xLim,
    yLim: view.yLim,
    xFmt: view.xFmt,
    yFmt: view.yFmt,
    showGrid: view.showGrid,
    showAxisBox: view.showAxisBox,
    xReversed: view.xReversed,
    titleFont: view.titleFont,
    titleEdit: staticTitleEdit(view.axisLabelStyles),
    fontSize: template.fontSize,
    baseLineWidth: canvasLineWidth(view.plotTemplate, defaultLineWidth),
    defaultTrace,
    refLines: view.refLines,
    seriesStyles: gridStyles,
    breakSeriesStyles,
    seriesLabels: view.seriesLabels,
    xKey: view.xKey,
    yKeys: view.yKeys,
    y2Keys: view.y2Keys,
    errKeys: view.errKeys,
    hiddenChannels: view.hiddenChannels,
    seriesOrder: view.seriesOrder,
    encodedFacets,
    // No on-plot tools until the window is focused (Key Decision 2) — "zoom"
    // is the inert default the XY background path also uses.
    tool: "zoom",
    theme,
    accent,
    syncKey: `qz-win-stack-${instanceId}`,
    bg,
    ensureBookData,
  });
  const { inkColor, isDark } = resolvePlotBg(bg);
  return (
    <>
      <div ref={hostRef} style={withNoteStrip(hostStyle, note)} />
      <FacetRefusalNote note={note} />
      {view.showLegend
        ? spatialLegends.map((legend) =>
            createPortal(
              <SpatialPanelLegend entries={legend.entries} title={legend.title} frameXY={legend.frameXY} columns={legend.columns} isDarkBg={isDark} inkColor={inkColor} />,
              legend.target,
              legend.key,
            ),
          )
        : null}
    </>
  );
}
