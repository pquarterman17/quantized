// The overlay cluster mounted on top of the plot canvas: the floating
// tool-dock (PlotToolbar) + active-tool resting hint (ToolHud) + the
// magnifier inset + the "no dataset" placeholder + readout/result chips +
// the interactive legend. Extracted out of PlotStage to keep it under its
// line-ceiling ratchet (component-ceiling guard in architecture.test.ts) —
// same reasoning as PlotStageMenus/useLiveSnapshotPublish's own extractions.
// Pure presentational: every value PlotStage already computed comes in as a
// prop, except `onSnapshotWindow` (snapshotToNewWindow) — a plain
// zero-argument command function, imported directly here rather than
// threaded through just to forward a stable reference (mirrors
// PlotStageMenus mounting SelectionMiniToolbar, which reads its own store
// slice instead of taking it as a prop).

import { useEffect, useState, type RefObject } from "react";
import type uPlot from "uplot";

import { allYKeysStale } from "../../lib/channelIndex";
import type { ColorScatterSpec } from "../../lib/colorscatter";
import { lazyRegion, useRegionLoaded } from "../../lib/lazyRegion";
import { emptyGraphReason, NO_RESOLVED_CURVES_REASON } from "../../lib/linkedCurvesLite";
import type { Measurement } from "../../lib/measure";
import type { FwhmResult } from "../../lib/peakwidth";
import type { PlotPayload } from "../../lib/plotdata";
import type { RegionStats } from "../../lib/regionStats";
import { waterfallRowRank, waterfallStaggeredRows } from "../../lib/waterfallOffset";
import type { SeriesCycle } from "../../lib/seriesStyleCycle";
import type { Dataset, DefaultTrace, SeriesStyle } from "../../lib/types";
import type { PlotTool } from "../../lib/uplotOpts";
import type { Readout } from "../../lib/uplotTools";
import { toast } from "../../store/toasts";
import { useApp, type IntegralResult } from "../../store/useApp";
import { snapshotToNewWindow } from "../windows/useWindowCommands";
const EmptyGraphNotice = lazyRegion(() => import("./EmptyGraphNotice"), "Plot");
const RangeHiddenNotice = lazyRegion(() => import("./RangeHiddenNotice"), "Plot"); // a fixed axis range with no point inside it
// The readout chips (bundle diet slice 32) draw nothing until a tool or a hover gives them
// something; the chunk loads once this cluster mounts, so the first hover finds it in.
const PlotReadouts = lazyRegion(() => import("./PlotReadouts"), "Plot");
import PlotLegend, { type PlotLegendProps } from "./PlotLegend";
import { useInBar } from "../../lib/barPlacement";
import { publishStageActions } from "./stageActionsBridge";
import PlotToolbar from "./PlotToolbar";
import { resultChipsVisible } from "./resultChipsVisible";
import ToolHud from "./ToolHud";
import { usePointLabelReadout } from "./usePointLabelLayout";
import type { PlotStageActions } from "./usePlotStageActions";
import type { GadgetChipState } from "./useGadgetChip";

// Bundle diet slice 4 (plans/BUNDLE_HEADROOM.md): the chips render only once
// an on-plot analysis tool has COMMITTED a result (∫ / ∩ / the ROI gadget),
// which is strictly a user action on the canvas — a freshly painted plot and
// a plot restored from a project both have none (the store holds these per
// dataset and the workspace format never serializes them). The gate below is
// the component's OWN visibility predicate, shared through
// `resultChipsVisible` so the gate and the component cannot drift apart.
const PlotResultChips = lazyRegion(() => import("./PlotResultChips"), "Plot");
// The cursor's x and y for the status bar: its own chunk.
const CursorPosition = lazyRegion(() => import("./CursorPosition"), "Plot");
// The magnifier shows only in inset mode: its own chunk (plot audit round 3).
const InsetPlot = lazyRegion(() => import("./InsetPlot"), "Inset");
// Graph layers (inset graphs of other data, images, tables): their own chunk.
const GraphLayers = lazyRegion(() => import("./GraphLayers"), "Inset");
// UX-A: Pointer-tool click selection + its on-canvas halo, its own chunk.
const PlotSelectionLayer = lazyRegion(() => import("./PlotSelectionLayer"), "Plot");

export interface PlotStageOverlaysProps {
  displayPayload: PlotPayload | null;
  /** Curves flagged `topX` that this drawing leaves out: the lazy readouts chunk says so in the status line (lib/topXCurves.ts). */
  topLeftOut?: readonly number[];
  /** The main plot: the magnifier inset is placed on its frame and outlines its source there. */
  plotRef?: RefObject<uPlot | null>;
  active: Dataset | null;
  tool: PlotTool;
  insetMode: boolean;
  showLegend: boolean;
  // Matches usePlotPayload's own return type exactly — PlotStage passes
  // these straight through from that hook.
  styleList: (SeriesStyle | undefined)[] | undefined;
  /** P1.4: an encoded render's finished legend text, 1:1 with the series. */
  legendLabels?: (string | undefined)[];
  /** P3.3 (`lib/seriesStyleCycle.ts`): the display positions PlotStage opted
   *  this view's canvas into, so the legend swatch and the magnifier inset
   *  resolve the same dash/glyph the plot behind them drew. */
  seriesCycle: SeriesCycle;
  plotted: number[];
  hidden: boolean[] | undefined;
  colorByColumns: Map<number, ColorScatterSpec>;
  isDarkBg: boolean;
  inkColor: string;
  defaultTrace: DefaultTrace;
  actions: PlotStageActions;
  readout: Readout | null;
  measurement: Measurement | null;
  stats: RegionStats | null;
  integral: IntegralResult | null;
  fwhm: FwhmResult | null;
  onClearIntegral: () => void;
  onClearFwhm: () => void;
  gadget: GadgetChipState;
  /** Error bars or spans are drawn: ink that is not at the points. */
  errorInk?: boolean;
}

export default function PlotStageOverlays(p: PlotStageOverlaysProps) {
  const inBar = useInBar(); // the window layout's Action bar has the tools
  useEffect(() => publishStageActions(p.actions));
  const hasLayers = useApp((s) => s.layers.length > 0);
  // An explicit empty selection is the fail-closed Origin apply (A3), never a user pick.
  const noCurves = useApp((s) => s.yKeys?.length === 0);
  const staleY = useApp((s) => allYKeysStale(s.yKeys, p.active?.data.labels.length ?? 0)); // the same predicate effectiveChannels drops them by
  const pointRow = usePointLabelReadout(p.active, p.displayPayload, p.readout?.idx);
  const setStatus = useApp((s) => s.setStatus);
  const xScale = useApp((s) => s.xScale);
  const yScale = useApp((s) => s.yScale);
  const y2Scale = useApp((s) => s.y2Scale);
  const y2Keys = useApp((s) => s.y2Keys);
  // Which curves a log axis cannot draw: computed in a lazy chunk, only once an axis is log.
  const [offLog, setOffLog] = useState<PlotLegendProps["offLog"]>(null);
  useEffect(() => {
    if (xScale !== "log" && yScale !== "log" && y2Scale !== "log") return void setOffLog(null);
    let live = true;
    void import("../../lib/logOffSeries").then((m) => {
      if (!live) return;
      const off = m.logOffSeries(p.displayPayload, p.plotted, { xScale, yScale, y2Scale, y2Keys });
      setOffLog(off && { off, note: m.LOG_OFF_NOTE, title: m.LOG_OFF_TITLE });
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [p.displayPayload, p.plotted, xScale, yScale, y2Scale, y2Keys]);
  const readoutsReady = useRegionLoaded(PlotReadouts, true, () => {
    // Reported once per mount (the hook's effect does not re-run on a fresh closure).
    const msg = "Could not load the graph readouts. Reload to try again.";
    setStatus(msg);
    toast(msg, "danger");
  });
  return (
    <>
      {p.displayPayload && !inBar && (
        <PlotToolbar
          onReset={p.actions.resetView}
          onSmartScale={p.actions.smartScale}
          onSavePng={p.actions.savePng}
          onCopyData={p.actions.copyData}
          onCopyFigure={p.actions.copyFigure}
          onSnapshotWindow={snapshotToNewWindow}
        />
      )}
      {p.displayPayload && <CursorPosition plotRef={p.plotRef} payload={p.displayPayload} />}
      {p.displayPayload && <ToolHud tool={p.tool} />}

      {p.insetMode && p.displayPayload && (
        // The overlay props carry the inset's own by name (styleList,
        // seriesCycle, hidden, plotRef): spread, not restated (eager bytes).
        <InsetPlot {...p} payload={p.displayPayload} />
      )}

      {!p.active && (
        <div
          className="qzk-ds-meta"
          style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}
        >
          Select a dataset to plot
        </div>
      )}

      {p.active && (p.active.data.metadata.map_only || emptyGraphReason(p.active) || (noCurves && p.plotted.length === 0) || (staleY && p.plotted.length === 0) || p.displayPayload?.data[0].length === 0) && (
        <EmptyGraphNotice datasetId={p.active.id} staleY={staleY && p.plotted.length === 0} reason={emptyGraphReason(p.active) ?? (noCurves ? NO_RESOLVED_CURVES_REASON : void 0)} />
      )}

      {p.displayPayload && <RangeHiddenNotice payload={p.displayPayload} styles={p.styleList} defaultTrace={p.defaultTrace} moreInk={p.errorInk} />}

      {readoutsReady && <PlotReadouts tool={p.tool} readout={p.readout} measurement={p.measurement} stats={p.stats} pointRow={pointRow} topLeftOut={p.topLeftOut} />}
      {resultChipsVisible({ integral: p.integral, fwhm: p.fwhm, gadget: p.gadget, armed: p.tool === "qfit" }) && (
        <PlotResultChips
          integral={p.integral}
          fwhm={p.fwhm}
          onClearIntegral={p.onClearIntegral}
          onClearFwhm={p.onClearFwhm}
          gadget={p.gadget}
          armed={p.tool === "qfit"}
        />
      )}
      {p.displayPayload && p.showLegend && (
        <PlotLegend
          series={p.displayPayload.series}
          styleList={p.styleList}
          labels={p.legendLabels}
          seriesCycle={p.seriesCycle}
          plotted={p.plotted}
          hidden={p.hidden}
          offLog={offLog}
          colorByColumns={p.colorByColumns}
          isDarkBg={p.isDarkBg}
          inkColor={p.inkColor}
          defaultTrace={p.defaultTrace}
          staggeredRows={waterfallStaggeredRows(p.displayPayload)}
          rowShift={waterfallRowRank(p.displayPayload)}
        />
      )}
      {/* After the legend: a layer paints over it, as the export stacks them (Origin's layer 2 over layer 1). */}
      {hasLayers && p.displayPayload && <GraphLayers plotRef={p.plotRef} />}
      {p.displayPayload && <PlotSelectionLayer plotRef={p.plotRef} plotted={p.plotted} tool={p.tool} />}
    </>
  );
}
