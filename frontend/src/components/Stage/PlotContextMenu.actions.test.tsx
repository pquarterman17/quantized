// The plot menus' rows run against the real store (GUI_REDESIGN_PLAN 3.3):
// axis reverse / tick format / scale, Insert, Fit this curve, Remove from graph,
// the legend box and Shift+F10.

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import type { PlotPayload } from "../../lib/plotdata";
import { useAnalysisSelection } from "../../store/analysisSelection";
import { usePlotSelection } from "../../store/plotSelection";
import { useApp } from "../../store/useApp";
import { allMenuLabels, clickMenuItem } from "../../test/contextMenuNav";
import PlotContextMenu from "./PlotContextMenu";
import type { PlotStageActions } from "./usePlotStageActions";

// Plot rect [100,100]→[500,400], identity scales: (300,250) is on curve 0, (150,350) far from both.
function fakePlot(): uPlot {
  return {
    over: { getBoundingClientRect: () => ({ left: 100, top: 100, right: 500, bottom: 400, width: 400, height: 300 }) },
    data: [[0, 100, 200, 300, 400], [10, 20, 150, 40, 50], [10, 20, 300, 40, 50]],
    series: [{}, { scale: "y" }, { scale: "y" }],
    scales: { x: { min: 0, max: 400 }, y: { min: 0, max: 300 } },
    posToVal: (px: number) => px,
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}
const payload = { series: [{ label: "A", unit: "" }, { label: "B", unit: "" }] } as unknown as PlotPayload;
const actions = { resetView: vi.fn() } as unknown as PlotStageActions;
const ds = { id: "d1", name: "d", data: { time: [0, 100, 200], values: [[1, 2], [3, 4], [5, 6]], labels: ["A", "B"], units: ["", ""], metadata: {} } };

function open(x: number, y: number) {
  cleanup();
  render(<PlotContextMenu x={x} y={y} plotRef={{ current: fakePlot() }} payload={payload} plotted={[0, 1]} hidden={[false, false]} actions={actions} onClose={vi.fn()} />);
}
const onCurve = () => open(300, 250);
const onArea = () => open(150, 350);
const onX = () => open(300, 420);

beforeEach(() => {
  usePlotSelection.setState({ sel: null });
  useApp.setState({
    datasets: [ds], activeId: "d1", selectedIds: [], xKey: null, yKeys: null, y2Keys: null, seriesStyles: {}, hiddenChannels: [],
    xReversed: false, xFmt: { mode: "auto", digits: 2 }, refLines: [], regionShades: [], curveFitOpen: false, history: [], future: [],
    viewHistory: [], viewFuture: [], plotWindows: [], xScale: "linear", showGrid: true, showLegend: true,
  });
});

describe("axis rows", () => {
  it("Reverse and Tick format edit the axis as the Axis dialog does, one undo step each", async () => {
    onX();
    clickMenuItem("Reverse");
    await waitFor(() => expect(useApp.getState().xReversed).toBe(true));
    expect(useApp.getState().history).toHaveLength(1);
    onX();
    clickMenuItem("Scientific");
    await waitFor(() => expect(useApp.getState().xFmt.mode).toBe("sci"));
    expect(useApp.getState().history).toHaveLength(2);
  });

  it("sets the scale", () => {
    onX();
    clickMenuItem("Log");
    expect(useApp.getState().xScale).toBe("log");
  });
});

describe("empty-area rows", () => {
  it("Reference line here and Shaded region land at the clicked x", async () => {
    onArea();
    clickMenuItem("Reference line here");
    expect(useApp.getState().refLines).toMatchObject([{ axis: "x", value: 50 }]);
    onArea();
    clickMenuItem("Shaded region");
    await waitFor(() => expect(useApp.getState().regionShades).toMatchObject([{ x1: 30, x2: 70, fullHeight: true }]));
  });

  it("lists Previous view only with an earlier view", () => {
    onArea();
    expect(allMenuLabels()).not.toContain("Previous view⌥←");
    expect(allMenuLabels().some((l) => l.startsWith("Previous view"))).toBe(false);
    useApp.setState({ viewHistory: [{ xLim: null, yLim: null }] as never });
    onArea();
    expect(allMenuLabels().some((l) => l.startsWith("Previous view"))).toBe(true);
  });
});

describe("curve rows", () => {
  it("Fit this curve… opens the fit on that curve's channel, not the first one drawn", async () => {
    open(300, 398); // on curve B (channel 1)
    clickMenuItem(/^Fit this curve…/);
    await waitFor(() => expect(useApp.getState().curveFitOpen).toBe(true));
    expect(useAnalysisSelection.getState().selection?.items[0]?.yKeys).toEqual([1]);
  });

  it("Remove from graph drops just that curve", async () => {
    onCurve();
    clickMenuItem("Remove from graph");
    await waitFor(() => expect(useApp.getState().yKeys).toEqual([1]));
  });

  it("Remove from graph is off when no other curve would be left visible", () => {
    useApp.setState({ hiddenChannels: [1] });
    onCurve();
    expect(screen.getByRole("menuitem", { name: "Remove from graph" })).toHaveAttribute("aria-disabled", "true");
  });
});

describe("the graph changes while its menu is open", () => {
  it("closes the menu, so its rows never edit another graph", () => {
    const onClose = vi.fn();
    render(<PlotContextMenu x={300} y={250} plotRef={{ current: fakePlot() }} payload={payload} plotted={[0, 1]} hidden={[false, false]} actions={actions} onClose={onClose} />);
    act(() => useApp.setState({ seriesStyles: { 0: { width: 2 } } })); // a change to the same graph keeps it open
    expect(onClose).not.toHaveBeenCalled();
    act(() => useApp.setState({ datasets: [ds, { ...ds, id: "d2" }], activeId: "d2" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("drops a pick that was still loading", async () => {
    onCurve();
    clickMenuItem("Remove from graph");
    act(() => useApp.setState({ datasets: [ds, { ...ds, id: "d2" }], activeId: "d2" }));
    await import("./plotMenuRun");
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(useApp.getState().yKeys).toBeNull();
    expect(useApp.getState().history).toHaveLength(0);
  });
});

describe("legend box and keyboard", () => {
  it("from the keyboard on a focused axis it is that axis' menu", () => {
    const u = fakePlot();
    const axis = document.createElement("div");
    axis.dataset.qzAxis = "y";
    (u as unknown as { root: unknown }).root = { ownerDocument: { activeElement: axis }, closest: () => null };
    render(<PlotContextMenu x={80} y={250} k plotRef={{ current: u }} payload={payload} plotted={[0, 1]} hidden={[false, false]} actions={actions} onClose={vi.fn()} />);
    expect(allMenuLabels()).toContain("Autoscale this axis");
    expect(screen.getByText("Y axis")).toBeInTheDocument();
  });

  it("from the keyboard with a curve selected it is that curve's menu, without rows for the point at the anchor", () => {
    usePlotSelection.setState({ sel: { kind: "series", channel: 1 } });
    render(<PlotContextMenu x={300} y={250} k plotRef={{ current: fakePlot() }} payload={payload} plotted={[0, 1]} hidden={[false, false]} actions={actions} onClose={vi.fn()} />);
    expect(screen.getByText("B")).toBeInTheDocument();
    const all = allMenuLabels();
    expect(all).toEqual(expect.arrayContaining(["Fit this curve…", "Remove from graph"]));
    expect(all.some((l) => /this point/.test(l))).toBe(false);
  });

  it("a right-click on the legend opens the legend's menu", () => {
    const legend = document.createElement("div");
    legend.className = "qzk-legend";
    const u = fakePlot();
    (u as unknown as { root: unknown }).root = { ownerDocument: { elementFromPoint: () => legend }, closest: () => null };
    render(<PlotContextMenu x={150} y={150} plotRef={{ current: u }} payload={payload} plotted={[0]} hidden={[false]} actions={actions} onClose={vi.fn()} />);
    expect(allMenuLabels()).toContain("Hide legend");
    expect(allMenuLabels()).not.toContain("Copy figure");
  });

  it("from the keyboard it is the plot's menu, not the curve under the anchor, and offers no placement rows", () => {
    render(<PlotContextMenu x={300} y={250} k plotRef={{ current: fakePlot() }} payload={payload} plotted={[0, 1]} hidden={[false, false]} actions={actions} onClose={vi.fn()} />);
    const all = allMenuLabels();
    expect(all.some((l) => l.startsWith("Copy figure"))).toBe(true);
    expect(all).not.toContain("Remove from graph");
    expect(all).not.toContain("Add text here…");
    expect(all).not.toContain("Reference line here");
  });
});
