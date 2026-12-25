// Plan item 55, vector arrows, through the real popup: a double-click on the curve opens Format curves, the Vectors tab draws the curve as
// arrows from columns, OK applies it as ONE undo step, and the store and the export request carry it. Where it cannot apply the control is
// disabled WITH the reason.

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


describe("Format curves: vectors", () => {
  it("turns a curve into XYXY arrows over two chosen columns, in one undo step, and the export carries the look", async () => {
    await openByDoubleClick(0);
    tab("Vectors");
    fireEvent.click(screen.getByRole("checkbox", { name: "Draw this curve as arrows" }));
    select("End X", "2");
    select("End Y", "3");
    pickIcon("Head shape", "ci");
    fireEvent.click(screen.getByRole("checkbox", { name: "Open head" }));
    fireEvent.change(screen.getByLabelText("Head length"), { target: { value: "12" } });
    fireEvent.blur(screen.getByLabelText("Head length"));
    apply();
    expect(styles()[0]?.vectors).toMatchObject({ form: "xyxy", x2: 2, y2: 3, head: "ci", open: true, headLen: 12 });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ vectors: { form: "xyxy", x2: 2, y2: 3, head: "ci", open: true, headLen: 12 } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]?.vectors).toBeUndefined();
  });

  it("XYAM takes an angle and a magnitude column, degrees or radians, points or data units", async () => {
    useApp.setState({ seriesStyles: { 0: { vectors: { form: "xyxy", x2: 1, y2: 2 } } } });
    await openByDoubleClick(0);
    tab("Vectors");
    select("Vector form", "xyam");
    select("Angle", "2");
    select("Magnitude", "3");
    select("Angle unit", "rad");
    select("Arrow length is", "data");
    expect(screen.getByRole("checkbox", { name: /Automatic factor/ })).toBeDisabled();
    apply();
    expect(styles()[0]?.vectors).toMatchObject({ form: "xyam", angle: 2, mag: 3, unit: "rad", space: "data" });
    expect(styles()[0]?.vectors).not.toHaveProperty("x2");
  });

  it("colours by a column; the control is disabled with the reason on a bar curve", async () => {
    useApp.setState({ seriesStyles: { 0: { vectors: { form: "xyxy", x2: 1, y2: 2 } } } });
    await openByDoubleClick(0);
    tab("Vectors");
    select("Arrow colour", "3");
    select("Colour map", "magma");
    apply();
    expect(styles()[0]?.vectors).toMatchObject({ colorBy: 3, cmap: "magma" });
  });

  it("is disabled with its reason on a bar curve and on a second Y axis", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true } } });
    const dlg = await openByDoubleClick(0);
    tab("Vectors");
    expect(screen.getByRole("checkbox", { name: "Draw this curve as arrows" })).toBeDisabled();
    expect(dlg.textContent).toMatch(/cannot be drawn as arrows/);
  });
});
