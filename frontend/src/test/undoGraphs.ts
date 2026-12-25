// What the undo-order tests share: two graphs on two datasets, and a read of everything undo may change.

import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { plotWindowDatasetId, plotWindowView } from "../store/windowDocuments";

export const app = () => useApp.getState();

export const sheet = (id: string): Dataset => ({
  id, name: id, data: { time: [1, 2, 3], values: [[10, 1], [20, 2], [30, 3]], labels: ["m", "n"], units: ["emu", "K"], metadata: {} },
});

export const win = (id: string, datasetId: string, z: number): PlotWindow => ({
  id, kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 480, h: 360 }, z, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});

/** Window A on sheet a and window B on sheet b, B in front; nothing done yet. */
export function twoGraphs(): void {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    ...defaultPlotView(), datasets: [sheet("a"), sheet("b")], activeId: "b", selectedIds: ["b"],
    plotWindows: [win("A", "a", 1), win("B", "b", 2)], focusedWindowId: "B",
  });
  useToasts.setState({ toasts: [] });
}

export type Range = [number, number];
/** A box zoom as the plot reports it: the drawn numbers before (an auto axis included) and after. */
export function zoom(x: Range, y: Range = [0, 40], y2?: Range): void {
  const s = app();
  s.recordView(
    { xLim: (s.xLim as Range | null) ?? [0, 4], yLim: (s.yLim as Range | null) ?? [0, 40], ...(y2 ? { y2Lim: s.y2Lim ?? [0, 5] } : {}) },
    { xLim: x, yLim: y, ...(y2 ? { y2Lim: y2 } : {}) },
  );
}

/** The state undo and redo answer for: the data, and per graph what it shows, how, and the range. */
export function picture() {
  const s = app();
  const look = (v: ReturnType<typeof plotWindowView>) => ({
    title: v.plotTitle, xScale: v.xScale, xLim: v.xLim, yLim: v.yLim, xStep: v.xStep, yStep: v.yStep, y2Lim: v.y2Lim, y2Step: v.y2Step,
  });
  return {
    data: s.datasets.map((d) => [d.id, d.name, d.data.values]),
    front: s.focusedWindowId,
    active: s.activeId,
    graphs: s.plotWindows.map((w) => (w.id === s.focusedWindowId ? [w.id, s.activeId, look(s)] : [w.id, plotWindowDatasetId(w), look(plotWindowView(w))])),
  };
}

export const notices = (): string[] => useToasts.getState().toasts.map((t) => t.msg);
