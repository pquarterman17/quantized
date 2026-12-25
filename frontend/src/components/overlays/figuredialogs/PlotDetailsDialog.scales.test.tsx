// Wave 53: colour by a column with its own scale, and size by a column with a fixed range and a square root, through the real popup
// (a double-click on the curve, the Fill and bars and Marks tabs, OK): the store holds the choices, one undo step takes them back.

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

describe("Format curves: colour scale and size range", () => {
  it("colour by column: a palette, range, levels and the colours beyond it are one apply", async () => {
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.click(screen.getByText("Color by"));
    fireEvent.change(screen.getByTitle("Colormap"), { target: { value: "coolwarm" } });
    fireEvent.click(screen.getByText("Reversed"));
    fireEvent.change(screen.getByLabelText("Color scale minimum"), { target: { value: "0" } });
    fireEvent.blur(screen.getByLabelText("Color scale minimum"));
    fireEvent.change(screen.getByLabelText("Color scale maximum"), { target: { value: "10" } });
    fireEvent.blur(screen.getByLabelText("Color scale maximum"));
    fireEvent.change(screen.getByLabelText("Color levels"), { target: { value: "5" } });
    fireEvent.blur(screen.getByLabelText("Color levels"));
    fireEvent.click(screen.getByText("Above the range"));
    fireEvent.change(screen.getByLabelText("Color key title"), { target: { value: "Temperature" } });
    expect(styles()[0]).toBeUndefined(); // nothing before OK
    apply();
    expect(styles()[0]?.colorBy).toBe(1);
    expect(styles()[0]?.colorScale).toEqual({
      palette: { name: "coolwarm", reverse: true, over: "#808080" }, min: 0, max: 10, levels: 5, bar: { title: "Temperature" },
    });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
  });

  it("an older palette sets only the colormap: no colour scale is stored, so the curve is drawn as before", async () => {
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.click(screen.getByText("Color by"));
    fireEvent.change(screen.getByTitle("Colormap"), { target: { value: "magma" } });
    apply();
    expect(styles()[0]).toMatchObject({ colorBy: 1, colormap: "magma" });
    expect(styles()[0]).not.toHaveProperty("colorScale");
  });

  it("size by column: a fixed range and a square root", async () => {
    await openByDoubleClick(0);
    tab("Marks");
    fireEvent.click(screen.getByText("Size by"));
    fireEvent.change(screen.getByLabelText("Size-by column minimum"), { target: { value: "2" } });
    fireEvent.blur(screen.getByLabelText("Size-by column minimum"));
    fireEvent.change(screen.getByLabelText("Size-by column maximum"), { target: { value: "50" } });
    fireEvent.blur(screen.getByLabelText("Size-by column maximum"));
    select("Size scale", "sqrt");
    apply();
    expect(styles()[0]).toMatchObject({ sizeBy: 1, sizeMin: 2, sizeMax: 50, sizeScale: "sqrt" });
    expect(buildExportStyles([0], styles(), null, false)[0]).toMatchObject({ size_by: 1, size_min: 2, size_max: 50, size_scale: "sqrt" });
  });
});
