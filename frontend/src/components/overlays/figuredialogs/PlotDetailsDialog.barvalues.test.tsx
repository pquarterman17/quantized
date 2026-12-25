// Wave 52, the value on a bar, through the real popup: a double-click on the curve opens Format curves,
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


describe("Format curves: the value on a bar", () => {
  it("is off by default; choosing a place, format, size, colour and turn is one undo step and rides the export request", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByLabelText("Value on the bar")).toHaveValue("off");
    expect(screen.queryByLabelText("Value format")).toBeNull();
    select("Value on the bar", "inside");
    select("Value format", "fixed");
    fireEvent.change(screen.getByLabelText("Value decimals"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Value size"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Value colour"), { target: { value: "#aa0000" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Turned text" }));
    expect(styles()[0]).toEqual({ bars: true }); // the draft only
    apply();
    expect(styles()[0]).toMatchObject({ barValue: "inside", barValueFmt: "fixed", barValueDigits: 1, barValueSize: 12, barValueColor: "#aa0000", barValueTurn: true });
    expect(useApp.getState().history).toHaveLength(1);
    expect(buildExportStyles([0], styles())[0]).toMatchObject({
      bars: true, bar_value: "inside", bar_value_fmt: "fixed", bar_value_digits: 1, bar_value_size: 12, bar_value_color: "#aa0000", bar_value_turn: true,
    });
    useApp.getState().undo();
    expect(styles()[0]).toEqual({ bars: true });
  });

  it("Off removes the label's own settings' effect; clearing a box unsets the key", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true, barValue: "outside", barValueSize: 14 } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.change(screen.getByLabelText("Value size"), { target: { value: "" } });
    select("Value on the bar", "off");
    apply();
    expect(styles()[0]?.barValue).toBeUndefined();
    expect(styles()[0]?.barValueSize).toBeUndefined();
    expect(buildExportStyles([0], styles())[0]).not.toHaveProperty("bar_value");
  });

  it("a plain line has no bars to label and says why", async () => {
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByLabelText("Value on the bar")).toBeDisabled();
    expect(screen.getByTitle(/Turn on Bars above to write the value/)).toBeInTheDocument();
  });

  it("the percent needs a 100 % stack and says so", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true, stack: true, barValue: "centre" } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByRole("checkbox", { name: "Percent" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Stack to 100 %" }));
    expect(screen.getByRole("checkbox", { name: "Percent" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Percent" }));
    apply();
    expect(styles()[0]).toMatchObject({ stackPercent: true, barValueShare: "percent" });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ bar_value_share: "percent", stack_percent: true });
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
