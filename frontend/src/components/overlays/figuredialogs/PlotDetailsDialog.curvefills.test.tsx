// Wave 52, the fill baseline, the stacks and the side-by-side bars, through the real popup: a double-click on the curve opens Format curves,
// "Fill and bars" is changed, OK applies it as ONE undo step, and the store and the export request carry it. Where an option cannot apply
// the control is disabled WITH the reason.

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { usePlotStageActions } from "../../Stage/usePlotStageActions";
import { buildExportStyles } from "../../../lib/exportStyles";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const DS: Dataset = {
  id: "d1",
  name: "ds",
  data: {
    time: [0, 1, 2],
    values: [[1, 0.1, 5, 7], [2, 0.1, 6, 8], [3, 0.1, 7, 9]],
    labels: ["Y", "Y err", "Other", "Third"],
    units: ["", "", "", ""],
    metadata: { error_channels: { 0: 1 } },
  },
};

function fakePlot(over: HTMLElement): uPlot {
  return {
    over,
    data: [[0, 100, 200, 300], [10, 20, 150, 40], [10, 20, 300, 40]],
    series: [{}, { scale: "y" }, { scale: "y" }],
    scales: { x: {}, y: {} },
    posToVal: (px: number) => px,
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}

let over: HTMLDivElement;
beforeEach(() => {
  over = document.createElement("div");
  over.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400 }) as DOMRect;
  document.body.appendChild(over);
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...defaultPlotView(), datasets: [DS], activeId: "d1", errKeys: {}, seriesStyles: {}, history: [], future: [],
    plotWindows: [], focusedWindowId: null, autoSeriesStyles: false,
  });
});
afterEach(() => over.remove());

/** Double-click the curve for `channel` on the Stage and mount the dialog host. */
async function openByDoubleClick(channel: number) {
  renderHook(() => usePlotStageActions({ current: fakePlot(over) }, null, null, undefined, [channel, 9]));
  over.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: 300, clientY: 250 }));
  await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel }));
  render(<FigureDialogs />);
  return screen.getByRole("dialog", { name: "Format curves" });
}
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const apply = () => fireEvent.click(screen.getByRole("button", { name: "OK" })); // OK = apply and close
const styles = () => useApp.getState().seriesStyles;
const select = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });


describe("Format curves: baselines, stacks and groups", () => {
  it("an area runs down to zero, the axis, a typed value or the next curve", async () => {
    useApp.setState({ seriesStyles: { 0: { fill: "under" } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    select("Fill", "axis");
    apply();
    expect(styles()[0]).toMatchObject({ fill: "under", fillBase: "axis" });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ fill: "under", fill_base: "axis" });
    expect(useApp.getState().history).toHaveLength(1);
  });

  it("a typed value is the baseline; back to zero removes it; the next curve is a fill between", async () => {
    useApp.setState({ seriesStyles: { 0: { fill: "under" } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    select("Fill", "value");
    fireEvent.change(screen.getByLabelText("Fill down to"), { target: { value: "2.5" } });
    apply();
    expect(styles()[0]).toMatchObject({ fill: "under", fillBase: 2.5 });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ fill_base: 2.5 });
    useApp.getState().undo();
    expect(styles()[0]).toEqual({ fill: "under" });
  });

  it("'Between' starts at the next plotted curve and drops the baseline", async () => {
    useApp.setState({ yKeys: [0, 2, 3], seriesStyles: { 0: { fill: "under", fillBase: "axis" } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    select("Fill", "between");
    apply();
    expect(styles()[0]?.fill).toEqual({ vs: 2 });
    expect(styles()[0]?.fillBase).toBeUndefined();
  });

  it("stacks a curve, then the whole stack to 100 %: every stacked curve on the axis carries it; unstacking clears it", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true }, 2: { bars: true, stack: true } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.queryByRole("checkbox", { name: "Stack to 100 %" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Stack on the curves above" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Stack to 100 %" }));
    apply();
    expect(styles()[0]).toMatchObject({ stack: true, stackPercent: true });
    expect(styles()[2]).toMatchObject({ stack: true, stackPercent: true });
    expect(buildExportStyles([0, 2], styles())[1]).toMatchObject({ stack: true, stack_percent: true });
    expect(useApp.getState().history).toHaveLength(1);
  });

  it("a stack on another Y axis is not touched by the flag", async () => {
    useApp.setState({ y2Keys: [2], seriesStyles: { 0: { bars: true, stack: true }, 2: { bars: true, stack: true } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.click(screen.getByRole("checkbox", { name: "Stack to 100 %" }));
    apply();
    expect(styles()[0]?.stackPercent).toBe(true);
    expect(styles()[2]?.stackPercent).toBeUndefined();
  });

  it("a log axis disables the 100 % stack and says why", async () => {
    useApp.setState({ yScale: "log", seriesStyles: { 0: { bars: true, stack: true } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByRole("checkbox", { name: "Stack to 100 %" })).toBeDisabled();
    expect(screen.getByText("needs a linear axis")).toBeInTheDocument();
  });

  it("bars stand side by side with a gap that every member of the group shares; a stacked bar cannot join", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true }, 2: { bars: true, barSide: true } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.click(screen.getByRole("checkbox", { name: "Side by side with the other bars" }));
    fireEvent.change(screen.getByLabelText("Gap between bars"), { target: { value: "20" } });
    apply();
    expect(styles()[0]).toMatchObject({ barSide: true, barGap: 0.2 });
    expect(styles()[2]).toMatchObject({ barSide: true, barGap: 0.2 });
    expect(buildExportStyles([0, 2], styles())[0]).toMatchObject({ bars: true, bar_side: true, bar_gap: 0.2 });
  });

  it("a plain line has nothing to stack or group and says why", async () => {
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByRole("checkbox", { name: "Stack on the curves above" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Side by side with the other bars" })).toBeDisabled();
    expect(screen.getByTitle(/Turn on Bars above to put this curve/)).toBeInTheDocument();
  });

  it("a figure nobody touched keeps its style", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    apply();
    expect(styles()[0]).toEqual({ bars: true });
    expect(useApp.getState().history).toHaveLength(0);
  });
});
