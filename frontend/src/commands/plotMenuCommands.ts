// The Plot menu's rows that had no command: the plot tools, the basic plot
// types, the graph elements edited in the Format panel, and Format curves
// (GUI_REDESIGN_PLAN section 4). Menu and palette only, so registered in the
// full command list (appCommands.ts), not the first-paint core one.

import { effectiveChannels } from "../lib/plotdata";
import { keyForTool } from "../lib/plotToolKeys";
import type { PlotTypeId } from "../lib/plotTypes";
import { onLoadFailure, runLazy } from "../lib/runLazy";
import type { PlotTool } from "../lib/uplotOpts";
import type { Action } from "../store/commands";
import { openFigureDialog } from "../store/figureDialogs";
import { inspectorShown, toggleInspector } from "../store/inspectorToggle";
import { toolbarPrefsSlot } from "../store/prefs";
import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";

const TOOLS: readonly (readonly [PlotTool, string, string])[] = [
  ["pointer", "Pointer", "Select and arrange graph objects."],
  ["pan", "Pan", "Drag to pan the view."],
  ["zoom", "Zoom box", "Drag a box to zoom into a region."],
  ["cursor", "Data cursor", "Click a point to read its coordinates."],
  ["measure", "Distance", "Drag between two points to read Δx, Δy and the slope."],
  ["stats", "Region statistics", "Drag a range to compute summary statistics."],
  ["integ", "Integrate range", "Drag a range for the area under the curve."],
  ["fwhm", "Peak width", "Drag a range to measure a peak's width at half maximum."],
  ["qfit", "Live fit", "Drag a region or place cursors for a live fit or analysis."],
  ["select", "Select rows", "Drag a range or a box to select rows; right-click to mask them."],
  ["lasso", "Lasso mask", "Drag an outline around points to mask them; Shift unmasks."],
];

const PLOT_TYPES_BASIC: readonly (readonly [PlotTypeId, string, string])[] = [
  ["line", "Line plot", "Draw the plotted columns as lines."],
  ["scatter", "Scatter plot", "Draw the plotted columns as points."],
  ["lineSymbol", "Line + symbol plot", "Draw the plotted columns as lines with a symbol at each point."],
  ["column", "Column plot", "Draw the plotted columns as vertical bars."],
  ["area", "Area plot", "Draw the plotted columns as filled areas."],
  ["doubleY", "Double-Y plot", "Give the second plotted column its own right-hand Y axis."],
];

/** Elements whose editor is a Format panel card: [id, label, card title, description]. */
const ELEMENTS: readonly (readonly [string, string, string, string])[] = [
  ["insert-title", "Graph title…", "Titles & labels", "Type the graph title and axis titles in the Format panel."],
  ["insert-refline", "Reference line…", "Reference lines", "Add a horizontal or vertical reference line in the Format panel."],
  ["insert-shade", "Shaded region…", "Region shades", "Shade a rectangular region of the graph from the Format panel."],
];

function openCard(title: string): void {
  // The graph cards are shown only over a graph or a map: go to one first.
  const { stageTab, setStageTab } = useApp.getState();
  if (stageTab !== "plot" && stageTab !== "map") setStageTab("plot");
  if (!inspectorShown()) toggleInspector();
  void runLazy("Opening the Format panel…", () => import("../lib/revealInspectorCard")).then(
    (m) =>
      m.revealInspectorCard(title).then((found) => {
        if (!found) toast(`Select a dataset to edit its ${title.toLowerCase()}.`, "info");
      }),
    onLoadFailure,
  );
}

function formatCurves(): void {
  const s = useApp.getState();
  const d = s.datasets.find((x) => x.id === s.activeId);
  const channel = d ? effectiveChannels(d.data, s.yKeys, s.xKey, d.channelRoles, s.seriesOrder)[0] : undefined;
  if (channel === undefined) s.setStatus("Plot a curve first: there is nothing to format");
  else openFigureDialog({ kind: "plotDetails", channel });
}

export const plotMenuCommands: Action[] = [
  ...TOOLS.map(([tool, label, description]): Action => ({
    id: `tool-${tool}`,
    group: "Plot",
    label,
    description,
    shortcut: keyForTool(tool) ?? undefined,
    keywords: "plot tool mouse toolbar",
    run: () => useApp.getState().setPlotTool(tool),
  })),
  ...PLOT_TYPES_BASIC.map(([type, label, description]): Action => ({
    id: `new-plot-${type}`,
    group: "Plot",
    label,
    description,
    keywords: "plot type chart",
    run: () => void runLazy("Loading plot types…", () => import("../lib/figureDialogActions")).then((m) => m.applyPlotType(type), onLoadFailure),
  })),
  ...ELEMENTS.map(([id, label, card, description]): Action => ({
    id, group: "Plot", label, description, keywords: "insert add graph element", run: () => openCard(card),
  })),
  {
    // View ▸ Toolbar labels: the same preference as Preferences ▸ Plot.
    id: "toolbar-labels",
    group: "View",
    label: "Toolbar labels",
    description: "Show a short caption beside each plot toolbar icon.",
    keywords: "toolbar button captions text icons",
    checked: () => Boolean(toolbarPrefsSlot.load().showButtonLabels),
    run: () => toolbarPrefsSlot.save({ ...toolbarPrefsSlot.load(), showButtonLabels: !toolbarPrefsSlot.load().showButtonLabels }),
  },
  {
    id: "format-curves",
    group: "Plot",
    label: "Format curves…",
    description: "Set a curve's color, line, symbol and error bars.",
    keywords: "curve style plot details series line marker",
    run: formatCurves,
  },
];
