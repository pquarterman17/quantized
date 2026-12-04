// Wave 50, the look of a bar or an area, through the real popup: a double-click on the curve on the Stage opens Plot details, a field of
// "Fill and bars" is changed, OK applies it as ONE undo step, and the store and the export request carry it. Where an option cannot
// apply the control is disabled WITH the reason.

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
  return screen.getByRole("dialog", { name: "Plot details" });
}
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const apply = () => fireEvent.click(screen.getByRole("button", { name: "OK" })); // OK = apply and close
const styles = () => useApp.getState().seriesStyles;
const select = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

const num = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Plot details: the look of a bar", () => {
  it("edits fill, pattern, border and bar width; OK is one undo step; the export request carries it", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true, color: "#7F469B" } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.change(screen.getByLabelText("Fill colour"), { target: { value: "#ffffff" } });
    num("Fill opacity", "100");
    select("Fill pattern", "forward");
    fireEvent.change(screen.getByLabelText("Pattern colour"), { target: { value: "#00aa44" } });
    num("Pattern line width", "1.5");
    num("Pattern spacing", "4");
    fireEvent.change(screen.getByLabelText("Border colour"), { target: { value: "#000000" } });
    num("Border width", "1");
    num("Bar width", "40");
    expect(styles()[0]).toEqual({ bars: true, color: "#7F469B" }); // the draft only
    apply();
    expect(styles()[0]).toMatchObject({
      bars: true, color: "#7F469B", fillColor: "#ffffff", fillAlpha: 1, fillPattern: "forward", patternColor: "#00aa44", patternWidth: 1.5,
      patternGap: 4, edgeColor: "#000000", edgeWidth: 1, barWidth: 0.4,
    });
    expect(useApp.getState().history).toHaveLength(1);
    expect(buildExportStyles([0], styles())[0]).toMatchObject({
      fill_color: "#ffffff", fill_alpha: 1, fill_pattern: "forward", pattern_color: "#00aa44", pattern_width: 1.5, pattern_gap: 4,
      edge_color: "#000000", edge_width: 1, bar_width: 0.4,
    });
    useApp.getState().undo();
    expect(styles()[0]).toEqual({ bars: true, color: "#7F469B" });
  });

  it("No fill and No border are the 'none' values, and clearing a box unsets the key", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.click(screen.getByRole("checkbox", { name: "No fill" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "No border" }));
    num("Bar width", "30");
    num("Bar width", "");
    apply();
    expect(styles()[0]).toMatchObject({ fillColor: "none", edgeColor: "none" });
    expect(styles()[0]?.barWidth).toBeUndefined();
  });

  it("an area has a fill and a pattern but no border and no bar width, and says why", async () => {
    useApp.setState({ seriesStyles: { 0: { fill: "under" } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByLabelText("Fill pattern")).not.toBeDisabled();
    expect(screen.getByLabelText("Border width")).toBeDisabled();
    expect(screen.getByLabelText("Bar width")).toBeDisabled();
    expect(screen.getAllByTitle(/belong to bars/).length).toBeGreaterThan(0);
  });

  it("a plain line has nothing to fill: every control is disabled and the reason is on the page", async () => {
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByText(/Turn on Bars or a Fill above/)).toBeInTheDocument();
    for (const l of ["Fill colour", "Fill opacity", "Fill pattern", "Border colour", "Border width", "Bar width"]) {
      expect(screen.getByLabelText(l), l).toBeDisabled();
    }
  });
});
