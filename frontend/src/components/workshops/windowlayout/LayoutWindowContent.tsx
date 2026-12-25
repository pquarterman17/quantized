// What a layout window shows (WORKSPACE_LAYOUT_PLAN P1): a plot-family
// window's body, by the SAME kind dispatch WindowCanvas uses in classic mode
// (the focused plot window is the one interactive `PlotStage`; every other
// visible window is a live background renderer), the Style window (the
// Inspector's cards), the Data window (the worksheet grid, ./DataWindow), the
// Analysis window (./AnalysisWindow) or a docked tool (./ToolDockedBody). The background renderers are the classic lazy chunks,
// so a window opened here and in classic is one fetch.
//
// Kept beside WindowCanvas rather than shared with it on purpose: classic
// mode stays byte-for-byte as it was until the layout is the default (plan
// Pn), and this subtree is lazy, so the duplication costs the eager bundle
// nothing.

import { useMemo } from "react";

import { lazyRegion } from "../../../lib/lazyRegion";
import type { PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { toolWindowOf } from "../../../lib/windowLayout/toolCatalog";
import { activate, setStacked } from "../../../lib/windowLayout/ops";
import type { WindowRef } from "../../../lib/windowLayout/types";
import { isToolMounted, rememberedToolTitle, type LayoutToolEntry } from "../../../store/layoutTools";
import { useApp } from "../../../store/useApp";
import { useWindowHydration } from "../../../store/windowHydration";
import { plotWindowDatasetId, plotWindowView } from "../../../store/windowDocuments";
import { applyLayout, plotIdOf, reopenRef, unpinAnalysis } from "../../../store/windowLayoutActions";
import PlotStage, { type PlotStageProps } from "../../Stage/PlotStage";
import { MapWindow, WorksheetWindow } from "../../windows/DocumentWindow";
import type { AnalysisHost } from "./analysisHost";
import { useAnalysisSource } from "./AnalysisTitle";
import DataWindowBody, { useDataSource } from "./DataWindow";
import { useInspected } from "./inspectedDatasets";
import { announce } from "./layoutAnnounce";
import { openMapWindow } from "./openMapWindow";
import ToolDockedBody from "./ToolDockedBody";
import { focusTitleBar } from "./useLayoutKeyboard";

const BackgroundPlotWindow = lazyRegion(() => import("../../windows/BackgroundPlotWindow"), "Window");
const PanelPlotWindow = lazyRegion(() => import("../../windows/PanelPlotWindow"), "Window");
const SnapshotPlotWindow = lazyRegion(() => import("../../windows/SnapshotPlotWindow"), "Window");
const FrozenStatisticalFigureStage = lazyRegion(() => import("../../windows/FrozenStatisticalFigureStage"), "Plot");
// The Inspector chunk classic mode already loads; its width grip is hidden here (windowlayout.css).
const StyleBody = lazyRegion(() => import("../../Inspector/Inspector"), "Format");
// The Analysis guide and tool list: a chunk of its own; the layout reaches it only through `host`.
const AnalysisWindowBody = lazyRegion(() => import("./AnalysisWindow"), "Analysis");

const focusOpenTool = (actionId: string): string | null => {
  const id = toolWindowOf(actionId);
  if (id === null || !isToolMounted(id)) return null;
  reopenRef(`tool:${id}`);
  return id;
};
const focusTool = (id: string) => focusTitleBar(`tool:${id}`);
const openMap = () => openMapWindow({ focus: false });

/** Open `ref` so that `guide` stays on screen: when they would share one tab cell, `ref` gets its own. */
function openBeside(ref: WindowRef, guide: WindowRef): void {
  reopenRef(ref);
  applyLayout((l) => {
    const slot = l.placements[guide]?.slot;
    return slot && l.placements[ref]?.slot === slot ? activate(setStacked(l, ref, true), guide) : l;
  });
}

/** The Analysis window's body with what it needs from the layout (./analysisHost). */
function AnalysisBody() {
  const source = useAnalysisSource();
  const inspected = useInspected(source.kind === "dataset" ? source.datasetId : "");
  // What the Data window would show: Inspect opens it only when that is the guided dataset.
  const data = useDataSource();
  const dataShows = data.kind === "dataset" ? data.datasetId : null;
  const host = useMemo<AnalysisHost>(() => {
    const openData = (datasetId: string): string | null => {
      if (dataShows !== datasetId) return "The Data panel shows another dataset (its pin, the Library selection or the focused graph); focus this dataset's plot or unpin Data first.";
      openBeside("data", "analysis"); // never over the guide the user is following
      return null;
    };
    return { source, inspected, announce, openData, unpin: unpinAnalysis, focusOpenTool, focusTool, openMap };
  }, [source, inspected, dataShows]);
  return <AnalysisWindowBody host={host} />;
}

const renderFrozenStage = (props: PlotStageProps) => <PlotStage {...props} />;

/** A plot-family window's dataset, or null when unbound or removed. */
export function datasetOf(win: PlotWindow, datasets: readonly Dataset[]): Dataset | null {
  const id = plotWindowDatasetId(win);
  return id ? (datasets.find((d) => d.id === id) ?? null) : null;
}

/** The title a window shows in its title bar and its accessible names. */
export function windowTitle(
  ref: WindowRef,
  plotWindows: readonly PlotWindow[],
  datasets: readonly Dataset[],
  tools?: ReadonlyMap<string, Pick<LayoutToolEntry, "title">>,
): string {
  if (ref === "style") return "Format";
  if (ref === "data") return "Data";
  if (ref === "analysis") return "Analysis";
  const id = plotIdOf(ref);
  const win = id === null ? undefined : plotWindows.find((w) => w.id === id);
  if (win) return win.title || datasetOf(win, datasets)?.name || "Untitled graph";
  return ref.startsWith("tool:") ? (tools?.get(ref.slice(5))?.title ?? rememberedToolTitle(ref.slice(5)) ?? ref.slice(5)) : ref;
}

export function PlotWindowBody({ win }: { win: PlotWindow }) {
  const focused = useApp((s) => s.focusedWindowId === win.id);
  const datasets = useApp((s) => s.datasets);
  const staged = useWindowHydration((s) => s.pending.has(win.id)) && !focused;
  const dataset = datasetOf(win, datasets);
  if (staged) {
    return (
      <div className="qzk-plotwin-placeholder" aria-hidden="true">
        {win.title || "…"}
      </div>
    );
  }
  if (win.kind === "snapshot" && win.snapshot) return <SnapshotPlotWindow frozen={win.snapshot} view={win.view} bg={win.bg} />;
  if (win.kind === "worksheet") return <WorksheetWindow dataset={dataset} windowId={win.id} />;
  if (win.kind === "map") return <MapWindow dataset={dataset} windowId={win.id} />;
  if (win.kind === "panel") return <PanelPlotWindow win={win} datasets={datasets} />;
  if (focused) {
    return win.document?.data.mode === "frozen" ? (
      <FrozenStatisticalFigureStage figureDocument={win.document} render={renderFrozenStage} />
    ) : (
      <PlotStage />
    );
  }
  return (
    <BackgroundPlotWindow
      dataset={dataset}
      view={plotWindowView(win)}
      bg={win.bg}
      linkGroup={win.linkGroup}
      linkYGroup={win.linkYGroup}
      document={win.document}
      windowId={win.id}
    />
  );
}

/** The body of any layout window the host renders today. */
export default function LayoutWindowContent({ refId }: { refId: WindowRef }) {
  const id = plotIdOf(refId);
  const win = useApp((s) => (id === null ? undefined : s.plotWindows.find((w) => w.id === id)));
  if (refId === "style") return <StyleBody />;
  if (refId === "data") return <DataWindowBody />;
  if (refId === "analysis") return <AnalysisBody />;
  if (refId.startsWith("tool:")) return <ToolDockedBody id={refId.slice(5)} />;
  if (win) return <PlotWindowBody win={win} />;
  return null;
}
