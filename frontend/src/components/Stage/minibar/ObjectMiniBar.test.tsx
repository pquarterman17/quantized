// The curve and axis mini-bars' controls and their life (GUI redesign 5.3).
// Where the bar goes is miniBarPlace.test.ts; real gestures and geometry are
// e2e/specs/mini-bars.spec.ts.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type uPlot from "uplot";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView } from "../../../lib/plotview";
import type { PlotTool } from "../../../lib/uplotOpts";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useFigureDialog } from "../../../store/figureDialogs";
import { usePlotSelection, type PlotSelection } from "../../../store/plotSelection";
import { useApp } from "../../../store/useApp";
import { makeFakePlot, type FakePlot } from "../../../test/plotSelectionFixture";
import { pressEscape } from "../../../test/pressEscape";
import PlotSelectionLayer from "../PlotSelectionLayer";

const st = () => useApp.getState();
let plot: FakePlot;

beforeEach(() => {
  usePlotSelection.setState({ sel: null });
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...defaultPlotView(), defaultTrace: "Line", plotTool: "pointer",
    datasets: [{ id: "d1", name: "s", data: { time: [1, 2], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} } }],
    activeId: "d1", yKeys: [0, 1], y2Keys: [], selectedAnnotationId: null, selectedShapeId: null, curveFitOpen: false,
    history: [], future: [], viewHistory: [], viewFuture: [],
  });
  plot = makeFakePlot();
});
afterEach(() => {
  document.body.innerHTML = "";
});

async function show(sel: PlotSelection, tool: PlotTool = "pointer") {
  const host = plot.stage.appendChild(document.createElement("div"));
  host.className = "qzk-stage";
  const ui = (t: PlotTool) => <PlotSelectionLayer plotRef={{ current: plot.u as uPlot | null }} plotted={[0, 1]} tool={t} />;
  const r = render(ui(tool), { container: host });
  act(() => usePlotSelection.setState({ sel }));
  return { ...r, tool: (t: PlotTool) => r.rerender(ui(t)) };
}
// jsdom lays nothing out, so the bar may count as out of sight: found by role either way.
const bar = (name: string) => screen.findByRole("toolbar", { name, hidden: true });
const noBar = () => expect(screen.queryByRole("toolbar", { hidden: true })).toBeNull();

describe("curve mini-bar", () => {
  it("colour, mode and a typed width: live, one undo step each", async () => {
    const user = userEvent.setup();
    await show({ kind: "series", channel: 1 });
    const b = within(await bar("Format this curve"));
    await user.click(b.getByRole("combobox", { name: "Curve color", hidden: true }));
    await user.click(await screen.findByRole("option", { name: "Series 5" }));
    await user.click(b.getByRole("radio", { name: "Line + symbol", hidden: true }));
    await user.type(b.getByLabelText("Curve line width"), "2.5");
    expect(st().seriesStyles[1]).toMatchObject({ color: "--series-5", marker: true, width: 2.5 });
    expect(st().history).toHaveLength(3);
    act(() => st().undo());
    expect(st().seriesStyles[1].width).toBeUndefined();
  });

  it("Line stays a line when Preferences draws every curve with symbols", async () => {
    useApp.setState({ defaultTrace: "Line + markers" });
    await show({ kind: "series", channel: 0 });
    const b = within(await bar("Format this curve"));
    expect(b.getByRole("radio", { name: "Line + symbol", hidden: true })).toBeChecked();
    fireEvent.click(b.getByRole("radio", { name: "Line", hidden: true }));
    expect(b.getByRole("radio", { name: "Line", hidden: true })).toBeChecked();
    expect(st().seriesStyles[0]).toMatchObject({ marker: false, explicit: true });
  });

  it("Hide becomes Show; the only visible curve cannot be hidden and says why", async () => {
    await show({ kind: "series", channel: 0 });
    const b = within(await bar("Format this curve"));
    fireEvent.click(b.getByRole("button", { name: "Hide", hidden: true }));
    expect(st().hiddenChannels).toEqual([0]);
    fireEvent.click(b.getByRole("button", { name: "Show", hidden: true }));
    act(() => st().toggleHidden(1));
    const hide = b.getByRole("button", { name: "Hide", hidden: true });
    expect(hide).toHaveAttribute("aria-disabled", "true");
    expect(hide).toHaveAccessibleDescription("It is the only visible curve.");
    fireEvent.click(hide);
    expect(st().hiddenChannels).toEqual([1]);
  });

  it("Fit this curve… opens the fit on exactly this curve; Format curve… opens its popup", async () => {
    await show({ kind: "series", channel: 1 });
    const b = within(await bar("Format this curve"));
    fireEvent.click(b.getByRole("button", { name: "Fit this curve…", hidden: true }));
    await waitFor(() => expect(st().curveFitOpen).toBe(true));
    expect(JSON.stringify(useAnalysisSelection.getState())).toContain('"yKeys":[1]');
    fireEvent.click(b.getByRole("button", { name: "Format curve…", hidden: true }));
    expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel: 1 });
  });
});

describe("axis mini-bar", () => {
  it("a range typed end by end is one view step; Autoscale takes it back to automatic", async () => {
    const user = userEvent.setup();
    useApp.setState({ yLim: [0, 4] });
    await show({ kind: "axis", axis: "y" });
    const b = within(await bar("Format this axis"));
    const [lo, hi] = [b.getByLabelText("Y axis range, minimum"), b.getByLabelText("Y axis range, maximum")];
    // 5 to 9 passes through 5 to 4, which is no range: nothing is written, and nothing typed is thrown away.
    await user.clear(lo);
    await user.type(lo, "5");
    expect(lo).toHaveAttribute("aria-invalid", "true");
    await user.click(hi);
    expect(lo).toHaveValue("5");
    expect(st().yLim).toEqual([0, 4]);
    await user.clear(hi);
    await user.type(hi, "9{Enter}");
    expect(st().yLim).toEqual([5, 9]);
    expect(st().viewHistory).toHaveLength(1);
    await user.click(b.getByRole("button", { name: "Autoscale", hidden: true }));
    expect(st().yLim).toBeNull();
    expect(b.getByRole("button", { name: "Autoscale", hidden: true })).toHaveAttribute("aria-disabled", "true");
  });

  it("a range that cannot be used is put back on leaving the fields", async () => {
    const user = userEvent.setup();
    useApp.setState({ xLim: [1, 2] });
    await show({ kind: "axis", axis: "x" });
    const lo = within(await bar("Format this axis")).getByLabelText("X axis range, minimum");
    await user.clear(lo);
    await user.type(lo, "abc");
    act(() => lo.blur());
    expect(lo).toHaveValue("1");
    expect(st().xLim).toEqual([1, 2]);
  });

  it("the axis type and the popup are that axis' own", async () => {
    useApp.setState({ y2Keys: [1] });
    await show({ kind: "axis", axis: "y2" });
    const b = within(await bar("Format this axis"));
    fireEvent.change(b.getByLabelText("Y2 axis type"), { target: { value: "log" } });
    expect([st().yScale, st().y2Scale]).toEqual(["linear", "log"]);
    fireEvent.click(b.getByRole("button", { name: "Format axis…", hidden: true }));
    expect(useFigureDialog.getState().open).toEqual({ kind: "axis", axis: "y2" });
  });
});

describe("the bar goes with its selection", () => {
  it("Escape on a button, and Escape in a field, close it and drop what was typed", async () => {
    await show({ kind: "axis", axis: "x" });
    await bar("Format this axis");
    await pressEscape();
    noBar();
    act(() => usePlotSelection.setState({ sel: { kind: "axis", axis: "x" } }));
    const lo = within(await bar("Format this axis")).getByLabelText("X axis range, minimum");
    fireEvent.change(lo, { target: { value: "2" } });
    fireEvent.keyDown(lo, { key: "Escape" });
    noBar();
    expect(st().xLim).toBeNull();
  });

  it("another object swaps the bar; the legend, another tool and no selection have none", async () => {
    const view = await show({ kind: "series", channel: 0 });
    await bar("Format this curve");
    act(() => usePlotSelection.setState({ sel: { kind: "axis", axis: "y" } }));
    await bar("Format this axis");
    expect(screen.queryByRole("toolbar", { name: "Format this curve", hidden: true })).toBeNull();
    view.tool("pan");
    noBar();
    view.tool("pointer");
    await bar("Format this axis");
    act(() => usePlotSelection.setState({ sel: { kind: "legend" } }));
    noBar();
  });

  it("a press on the plot lets the pointer through the bar until it is released; a press on the bar does not", async () => {
    await show({ kind: "series", channel: 0 });
    const b = await bar("Format this curve");
    fireEvent.pointerDown(b);
    expect(b).not.toHaveAttribute("data-through");
    fireEvent.pointerDown(b.parentElement!);
    expect(b).toHaveAttribute("data-through");
    fireEvent.pointerUp(document.body);
    expect(b).not.toHaveAttribute("data-through");
  });
});
