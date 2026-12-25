// Palette entries for the plot tools that left the plot's right-click menu
// (GUI_REDESIGN_PLAN 3.3). Palette only, so registered in the full command list
// (menuOnlyCommands), not the first-paint core one. The menu-tree branch
// (step 3.2) has a fuller file of this name that supersedes this one.

import { keyForTool } from "../lib/plotToolKeys";
import type { PlotTool } from "../lib/uplotOpts";
import type { Action } from "../store/commands";
import { useApp } from "../store/useApp";

const TOOLS: readonly (readonly [PlotTool, string, string])[] = [
  ["measure", "Distance", "Drag between two points to read Δx, Δy and the slope."],
  ["fwhm", "Peak width", "Drag a range to measure a peak's width at half maximum."],
  ["qfit", "Live fit", "Drag a region or place cursors for a live fit or analysis."],
];

export const plotMenuCommands: Action[] = TOOLS.map(([tool, label, description]): Action => ({
  id: `tool-${tool}`,
  group: "Plot",
  section: "Display",
  label,
  description,
  shortcut: keyForTool(tool) ?? undefined,
  keywords: "plot tool mouse toolbar gadget measure fwhm",
  paletteOnly: true,
  run: () => useApp.getState().setPlotTool(tool),
}));
