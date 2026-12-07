// A SNAPSHOT window's content (MULTI_PLOT_PLAN item 11): the same render core
// the live windows use (PlotViewport), fed from the window's FROZEN display
// bundle instead of the fetch/compose pipeline — no fetch, no rowstate, no
// dataset binding, no tool plugins. Frozen means frozen: toggling row
// exclusion (or anything else) on the source dataset never changes what this
// window draws, because nothing here reads a dataset at all — the bundle was
// deep-copied at freeze time (lib/plotsnapshot's freezePlotSnapshot).
//
// The window's `view` is the source's live view frozen at the same moment, so
// axes/labels/scales/styling render as they did on screen. Theme/accent and
// the global Preferences plot defaults (defaultTrace/defaultLineWidth) stay
// live — they're app-wide display settings, deliberately excluded from
// PlotView (see lib/plotview's module doc), not part of the frozen data.
//
// P3.3 auto dash/marker cycle: this window passes NO `seriesCycle` and that is
// correct, because the bundle's `styleList` already carries the cycle RESOLVED
// (`Stage/useLiveSnapshotPublish.ts` applies it before publishing). A frozen
// plot's dashes are part of what was on screen, so they are frozen with the
// data — passing raw styles plus a cycle would have let the preference change a
// snapshot taken months earlier, which is the opposite of what "frozen" means.

import { useMemo, useRef } from "react";
import type uPlot from "uplot";

import {
  thawEntries,
  thawScales,
  thawList,
  type FrozenPlotBundle,
} from "../../lib/plotsnapshot";
import { canvasLineWidth, resolveTemplate } from "../../lib/plotTemplates";
import type { PlotBg, PlotView } from "../../lib/plotview";
import { LINEAR_PATHS, POINTS_PATHS, STEPPED_MID_PATHS, STEPPED_PATHS, STEPPED_PATHS_PRE } from "../../lib/uplotPaths";
import { useApp } from "../../store/useApp";
import { staticTitleEdit } from "../../lib/staticTitleEdit";
import PlotViewport from "../Stage/PlotViewport";

export interface SnapshotPlotWindowProps {
  /** The frozen display bundle captured at freeze time (`PlotWindow.snapshot`). */
  frozen: FrozenPlotBundle;
  /** The source window's view, frozen at the same moment (`PlotWindow.view`). */
  view: PlotView;
  /** This window's background override (item 18) — same contract as
   *  `BackgroundPlotWindow`'s `bg` prop. */
  bg?: PlotBg;
}

export default function SnapshotPlotWindow({ frozen, view, bg }: SnapshotPlotWindowProps) {
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const defaultTrace = useApp((s) => s.defaultTrace);
  const defaultLineWidth = useApp((s) => s.defaultLineWidth);
  const plotRef = useRef<uPlot | null>(null);

  // Thaw the JSON-safe at-rest shapes back into PlotViewport's render shapes
  // once per bundle (a frozen bundle's identity never changes, so these are
  // stable for the window's whole life — no uPlot rebuild churn).
  const errorBars = useMemo(() => thawEntries(frozen.errorBars), [frozen]);
  const styleList = useMemo(() => thawList(frozen.styleList), [frozen]);
  const labelList = useMemo(() => thawList(frozen.labelList), [frozen]);
  const colorByColumns = useMemo(() => thawScales(thawEntries(frozen.colorByColumns)), [frozen]);
  const hidden = useMemo(() => frozen.hidden ?? undefined, [frozen]);

  return (
    <PlotViewport
      plotRef={plotRef}
      displayPayload={frozen.payload}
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
      y2Step={view.y2Step}
      xFmt={view.xFmt}
      yFmt={view.yFmt}
      showGrid={view.showGrid}
      axisBox={view.showAxisBox}
      plotFrame={view.plotFrame}
      axisLabelEdit={staticTitleEdit(view.axisLabelStyles, view.axisLabelOffsets)}
      xReversed={view.xReversed}
      exchangeXY={view.exchangeXY}
      fontSize={resolveTemplate(view.plotTemplate).fontSize}
      baseLineWidth={canvasLineWidth(view.plotTemplate, defaultLineWidth)}
      defaultTrace={defaultTrace}
      steppedPaths={STEPPED_PATHS}
      steppedPathsPre={STEPPED_PATHS_PRE}
      steppedPathsMid={STEPPED_MID_PATHS}
      linearPaths={LINEAR_PATHS}
      pointsPaths={POINTS_PATHS}
      // A static compare window: no wheel-zoom, no on-plot tools (decision #2
      // applies a fortiori — a snapshot window is never even focusable).
      wheelZoom={false}
      title={view.plotTitle}
      xAxisLabel={view.xAxisLabel}
      yAxisLabel={view.yAxisLabel}
      y2AxisLabel={view.y2AxisLabel}
      refLines={view.refLines}
      annotations={view.annotations}
      regionShades={view.regionShades}
      seriesStyles={styleList}
      plotted={frozen.plotted}
      seriesLabels={labelList}
      errorBars={errorBars}
      colorByColumns={colorByColumns}
      hidden={hidden}
      tool="zoom"
      onReadout={() => {}}
      peakWizardEdit={null}
      anchorEdit={null}
      bg={bg}
    />
  );
}
