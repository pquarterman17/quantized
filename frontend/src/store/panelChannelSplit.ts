// "One panel per channel" of a panel window: the option that lists each multi-channel sheet once per plotted Y channel
// (on) or back as one cell per sheet (off). One setting on the window's record (`PlotWindow.panel.cellChannels`), one undo step.
// Imported by the window's lazy control only.

import { applyCellEdit } from "../lib/panelChannelCells";
import { channelSplitState, isChannelSplit, mergePanel, splitPanel } from "../lib/panelChannelOption";
import { useApp } from "./useApp";

export function setPanelChannelSplit(winId: string, on: boolean): void {
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === winId && w.kind === "panel" && w.panel);
  const panel = win?.panel;
  if (!panel || panel.layout === "overlay" || channelSplitState(panel, s.datasets) === (on ? "on" : "off")) return;
  const next = on ? splitPanel(panel, s.datasets) : mergePanel(panel);
  if (on && !isChannelSplit(next)) return; // nothing plots several channels: nothing to split
  s.recordHistory("panel per channel");
  useApp.setState((st) => ({
    plotWindows: st.plotWindows.map((w) => (w.id === winId && w.panel ? { ...w, panel: applyCellEdit(w.panel, next) } : w)),
  }));
}
