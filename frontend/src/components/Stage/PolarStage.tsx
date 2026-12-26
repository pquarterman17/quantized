// Polar plot mode: render the active series with x interpreted as an angle (deg)
// and y as the radius. For angular-dependence data (signal vs sample rotation).
// Canvas2D, self-contained (mirrors MapStage's render approach); a "✺" toggle in
// the plot toolbar enters/leaves it. All plotted channels share one radial scale.
//
// This file is the thin FOCUSED-window wrapper (MULTI_PLOT_PLAN item 15): it
// reads the live singleton store fields and feeds them to `PolarStageCore`
// (the props-driven Canvas2D renderer) — a background window feeds the same
// core from its own `PlotView` snapshot instead (`windows/
// BackgroundAltModes.tsx`), so the two paths can never drift.

import { useMemo, useSyncExternalStore } from "react";

import { useInBar } from "../../lib/barPlacement";
import { polarLegendRows } from "../../lib/polarLegend";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { getPolarMapMode, setPolarMapMode, subscribePolarMapMode } from "../../lib/polarMapMode";
import { openFigureDialog } from "../../store/figureDialogs";
import { useActiveDataset, useApp } from "../../store/useApp";
import PolarMapStage from "../workshops/polarmap/PolarMapStage";
import PlotLegend from "./PlotLegend";
import PlotRowRangeChip from "./PlotRowRangeChip";
import PolarStageCore from "./PolarStageCore";
import RadarStageCore from "./RadarStageCore";
import SmithStageCore from "./SmithStageCore";
import Icon from "../primitives/Icon";
import { GEAR } from "../../lib/glyphPaths";
import { POLAR, POLAR_MAP } from "../../lib/glyphPathsPanels";

export default function PolarStage() {
  const active = useActiveDataset();
  const yKeys = useApp((s) => s.yKeys);
  const seriesStyles = useApp((s) => s.seriesStyles);
  const showGrid = useApp((s) => s.showGrid);
  const polar = useApp((s) => s.polar);
  const chart = useApp((s) => s.chart);
  const seriesLabels = useApp((s) => s.seriesLabels);
  const plotTitle = useApp((s) => s.plotTitle);
  const titleFont = useApp((s) => s.titleFont), captionStyle = useApp((s) => s.axisLabelStyles.x);
  const text = useMemo(() => ({ title: plotTitle, titleFont, captionStyle }), [plotTitle, titleFont, captionStyle]); // the plot title and the caption, in their look
  const radar = chart?.kind === "radar";
  const smith = chart?.kind === "smith";
  const own = radar || smith; // a chart with its own popup (not the polar one)
  const rowRange = useApp((s) => s.rowRange);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const setPolarMode = useApp((s) => s.setPolarMode);
  const mapMode = useSyncExternalStore(subscribePolarMapMode, getPolarMapMode);
  const showLegend = useApp((s) => s.showLegend);
  // The plain polar plot's legend: one box, as the X-Y plot's, over the same rows the export lists (`lib/polarLegend`).
  const legend = showLegend && !own && !mapMode ? polarLegendRows(active, yKeys, seriesStyles) : null;
  const inBar = useInBar(); // View as is the way back there
  const { inkColor, isDark } = resolvePlotBg();

  return (
    <div className="qzk-stage">
      {smith ? (
        <SmithStageCore
          dataset={active}
          yKeys={yKeys}
          seriesStyles={seriesStyles}
          seriesLabels={seriesLabels}
          showGrid={showGrid}
          showLegend={showLegend}
          chart={chart}
          title={plotTitle}
          rowRange={rowRange}
          onOpenOptions={() => openFigureDialog({ kind: "smith" })}
          onOpenCurve={(channel) => openFigureDialog({ kind: "smithCurve", channel })}
          theme={theme}
          accent={accent}
        />
      ) : radar ? (
        <RadarStageCore
          dataset={active}
          yKeys={yKeys}
          seriesStyles={seriesStyles}
          seriesLabels={seriesLabels}
          showGrid={showGrid}
          showLegend={showLegend}
          chart={chart}
          title={plotTitle}
          rowRange={rowRange}
          onOpenOptions={() => openFigureDialog({ kind: "radar" })}
          onOpenCurve={(channel) => openFigureDialog({ kind: "radarCurve", channel })}
          theme={theme}
          accent={accent}
        />
      ) : mapMode ? (
        <PolarMapStage />
      ) : (
        <PolarStageCore
          dataset={active}
          yKeys={yKeys}
          seriesStyles={seriesStyles}
          showGrid={showGrid}
          options={polar} text={text}
          onOpenOptions={(part) => openFigureDialog({ kind: "polar", part })}
          rowRange={rowRange}
          theme={theme}
          accent={accent}
        />
      )}
      <div className="qzk-glass qzk-float-tools">
        <button aria-label="Polar map" className={`qzk-tool-btn${mapMode ? " active" : ""}`} disabled={own} title={own ? "Not for a radar or Smith chart" : "Polar map / pole figure (heatmap of tilt x azimuth)"} onClick={() => setPolarMapMode(!mapMode)}>
          <Icon d={POLAR_MAP} />
        </button>
        <button aria-label={smith ? "Smith options" : radar ? "Radar options" : "Polar options"} className="qzk-tool-btn" disabled={mapMode && !own} title={smith ? "Input columns, Z0, grid and point labels (or double-click the chart)" : radar ? "Direction, first spoke, scale, rings and spoke names (or double-click the chart)" : mapMode ? "The polar map has no options here" : "Direction, zero, steps and radius range (or double-click the graph)"} onClick={() => openFigureDialog(smith ? { kind: "smith" } : radar ? { kind: "radar" } : { kind: "polar", part: "angle" })}>
          <Icon d={GEAR} />
        </button>
        {!inBar && <button aria-label="Cartesian plot" className="qzk-tool-btn active" title="Back to a cartesian plot" onClick={() => { setPolarMapMode(false); setPolarMode(false); }}>
          <Icon d={POLAR} />
        </button>}
      </div>
      {legend && <PlotLegend {...legend} isDarkBg={isDark} inkColor={inkColor} polar />}
      <PlotRowRangeChip alt />
      {!active && (
        <div className="qzk-ds-meta" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
          Select a dataset to plot
        </div>
      )}
    </div>
  );
}
