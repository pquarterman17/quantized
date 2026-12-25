// Wave 53, the look of the drop lines, through the real popup: a double-click on the curve opens Format curves, "Marks" is changed, OK applies
// it as ONE undo step, and the store and the export request carry it.

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type uPlot from "uplot";
import { pickIcon } from "../../../test/iconSelect";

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


describe("Format curves: the drop line look", () => {
  it("shows only with drop lines on; colour, width, dash and every n-th are one undo step and ride the export request", async () => {
    await openByDoubleClick(0);
    tab("Marks");
    expect(screen.queryByLabelText("Drop line width")).toBeNull();
    select("Drop lines", "both");
    fireEvent.change(screen.getByLabelText("Drop line colour"), { target: { value: "#aa0000" } });
    fireEvent.change(screen.getByLabelText("Drop line width"), { target: { value: "2" } });
    pickIcon("Drop line dash", "dashed");
    fireEvent.change(screen.getByLabelText("Drop line every"), { target: { value: "3" } });
    expect(styles()[0]).toBeUndefined(); // the draft only
    apply();
    expect(styles()[0]).toMatchObject({ dropLines: "both", dropColor: "#aa0000", dropWidth: 2, dropDash: "dashed", dropEvery: 3 });
    expect(useApp.getState().history).toHaveLength(1);
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ drop_lines: "both", drop_color: "#aa0000", drop_width: 2, drop_dash: "dashed", drop_every: 3 });
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
  });

  it("ignores a width out of range and clears a box to unset the key", async () => {
    useApp.setState({ seriesStyles: { 0: { dropLines: "x", dropWidth: 3 } } });
    await openByDoubleClick(0);
    tab("Marks");
    fireEvent.change(screen.getByLabelText("Drop line width"), { target: { value: "99" } });
    fireEvent.change(screen.getByLabelText("Drop line width"), { target: { value: "" } });
    apply();
    expect(styles()[0]?.dropWidth).toBeUndefined();
    expect(buildExportStyles([0], styles())[0]).not.toHaveProperty("drop_width");
  });

  it("a plot nobody touched keeps its style", async () => {
    useApp.setState({ seriesStyles: { 0: { dropLines: "x" } } });
    await openByDoubleClick(0);
    tab("Marks");
    apply();
    expect(styles()[0]).toEqual({ dropLines: "x" });
    expect(useApp.getState().history).toHaveLength(0);
  });
});
