// "View as": which of the graph's four pictures is on screen, how to switch, and what each takes from the bar. The
// four are exclusive here; the store keeps them as separate flags (a plot can remember a stack under its polar view),
// so switching clears whichever flag would still win over the one asked for.

import { getPlots2Mode, setPlots2Mode } from "../lib/plots2Mode";
import { setPolarMapMode } from "../lib/polarMapMode";
import type { PlotTool } from "../lib/uplotOpts";
import { historyTop, toastWithUndo } from "../lib/undoToast";
import { stackLayoutOn } from "./plotViewSettings";
import { useApp } from "./useApp";

type AppState = ReturnType<typeof useApp.getState>;

/** `chart`: a view with its own picture (parallel coordinates, hexbin, ...); it is none of the four. */
export type ViewMode = "overlay" | "stacked" | "polar" | "statistics" | "chart";

export const VIEW_CHOICES: readonly { mode: Exclude<ViewMode, "chart">; text: string; desc: string }[] = [
  { mode: "overlay", text: "Overlay", desc: "Every curve on one pair of axes" },
  { mode: "stacked", text: "Stacked", desc: "Each curve in its own panel" },
  { mode: "polar", text: "Polar", desc: "X as the angle, Y as the radius" },
  { mode: "statistics", text: "Statistics", desc: "Box, violin, histogram, Q-Q and other statistical plots" },
];

/** The picture on screen (PlotStage's own order: a chart, polar, statistics, panels, the overlaid plot). */
export function viewMode(s: AppState): ViewMode {
  if (getPlots2Mode()) return "chart";
  if (s.polarMode) return "polar";
  if (s.statMode) return "statistics";
  return stackLayoutOn(s) ? "stacked" : "overlay";
}

export function setViewMode(mode: Exclude<ViewMode, "chart">): void {
  const s = useApp.getState();
  if (viewMode(s) === mode) return;
  const hadBreak = s.composition?.kind === "break";
  const top = s.history.at(-1)?.seq;
  setPlots2Mode(null);
  setPolarMapMode(false);
  if (s.polarMode && mode !== "polar") s.setPolarMode(false);
  if (s.statMode && mode !== "statistics") s.setStatMode(false);
  if (mode === "overlay" && stackLayoutOn(useApp.getState())) s.setStackMode(false);
  if (mode === "polar" && !s.polarMode) s.setPolarMode(true);
  if (mode === "statistics" && !s.statMode) s.setStatMode(true);
  if (mode === "stacked" && !stackLayoutOn(useApp.getState())) s.setStackMode(true);
  foldSteps(top);
  // Leaving the panels also removes an axis break: say so, with the way back.
  if (hadBreak && mode === "overlay") toastWithUndo("removed the axis break", "info", historyTop());
}

/** Leaving one view for another can clear two flags: that is still one step to undo. */
function foldSteps(top: number | undefined): void {
  const s = useApp.getState();
  const from = top === undefined ? 0 : s.history.findIndex((h) => h.seq === top) + 1;
  const made = s.history.slice(from);
  if (made.length > 1) s.foldHistorySince(top, "change view", made[0].snapshot);
}

const PANEL_TOOLS: readonly PlotTool[] = ["pointer", "zoom", "pan", "cursor", "select"];
const NOT_ON_PANELS = "Works on a single graph: choose View as Overlay first";
const OWN_PICTURE = "This view has no X-Y axes for the tool: choose View as Overlay first";

/** Why a pointer tool has nothing to act on in this view, or null. */
export function toolBlock(mode: ViewMode, tool: PlotTool): string | null {
  if (mode === "overlay" || tool === "pointer") return null;
  if (mode === "stacked") return PANEL_TOOLS.includes(tool) ? null : NOT_ON_PANELS;
  return OWN_PICTURE;
}

/** Escape with nothing left to cancel (no tool armed, nothing being drawn): back to Overlay. False = not for us.
 *  Only from Polar, Statistics and a plain stack: a facet grid, an axis break or a multi-panel page is part of the
 *  document, and leaving a chart view is not in the history, so a stray Escape could not be taken back. */
export function escapeToOverlay(): boolean {
  const s = useApp.getState();
  const mode = viewMode(s);
  if (s.plotTool !== "pointer" || s.drawShapeKind || mode === "overlay" || mode === "chart") return false;
  // Anything a stack holds beyond the per-channel flag (it may also lie under a polar or statistics view).
  if (stackLayoutOn({ ...s, stackMode: false })) return false;
  const top = historyTop()?.seq;
  setViewMode("overlay");
  const made = historyTop();
  if (made && made.seq !== top) toastWithUndo("back to Overlay", "info", made);
  return true;
}

// ── The graph set's other one-click actions ──

/** Arm a pointer tool; it ends any drawing mode, so one mode is on at a time. */
export function armTool(tool: PlotTool): void {
  const s = useApp.getState();
  if (s.drawShapeKind) s.setDrawShapeKind(null);
  s.setPlotTool(tool);
}

/** One undo step: the axis goes to log, or back to linear. */
export function toggleLog(axis: "x" | "y"): void {
  const s = useApp.getState();
  if (axis === "x") s.setXScale(s.xScale === "log" ? "linear" : "log");
  else s.setYScale(s.yScale === "log" ? "linear" : "log");
}

/** Every axis back to automatic limits (the A key's own step in the view history). */
export function autoscaleView(): void {
  const s = useApp.getState();
  s.recordView({ xLim: s.xLim, yLim: s.yLim, y2Lim: s.y2Lim }, { xLim: null, yLim: null, y2Lim: null });
}
