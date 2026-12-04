// Plot details > Rows (audit row C61), entered the way the user does: a double-click on the curve, typing in the tab, OK. The rows
// land in the curve's style (one undo step), the plot draws them, and a worksheet edit above them moves them.

import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { usePlotStageActions } from "../../Stage/usePlotStageActions";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { shiftRowRangesForDelete, shiftRowRangesForInsert } from "../../../store/rowRangeShift";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const DS: Dataset = {
  id: "d1", name: "ds",
  data: { time: Array.from({ length: 30 }, (_v, i) => i), values: Array.from({ length: 30 }, (_v, i) => [i, 2 * i]), labels: ["Y", "Z"], units: ["", ""], metadata: {} },
};
let over: HTMLDivElement;
const fakePlot = (el: HTMLElement) => ({ over: el, data: [[0, 100, 200, 300], [10, 20, 150, 40]], series: [{}, { scale: "y" }], scales: { x: {}, y: {} }, posToVal: (px: number) => px, valToPos: (v: number) => v }) as unknown as uPlot;
beforeEach(() => {
  over = document.createElement("div");
  over.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400 }) as DOMRect;
  document.body.appendChild(over);
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [DS], activeId: "d1", seriesStyles: {}, history: [], future: [], plotWindows: [], focusedWindowId: null, autoSeriesStyles: false });
});
afterEach(() => { cleanup(); over.remove(); });

async function open(channel = 0) {
  renderHook(() => usePlotStageActions({ current: fakePlot(over) }, null, null, undefined, [channel, 9]));
  over.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: 300, clientY: 250 }));
  await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel }));
  render(<FigureDialogs />);
  fireEvent.click(screen.getByRole("tab", { name: "Rows" }));
}
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, text: string) => { fireEvent.change(field(label), { target: { value: text } }); fireEvent.blur(field(label)); };
const rows = () => useApp.getState().seriesStyles[0]?.rows;

describe("Plot details > Rows", () => {
  it("rows from and to are the worksheet's own 1-based numbers; OK stores them 0-based in one undo step", async () => {
    await open();
    type("First row of this curve", "21");
    type("Last row of this curve", "24");
    expect(rows()).toBeUndefined(); // nothing before OK
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(rows()).toEqual({ from: 20, to: 23 });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(rows()).toBeUndefined();
  });

  it("every n-th, and All rows takes the limit back; blank fields mean the whole sheet", async () => {
    await open();
    type("Every n-th row of this curve", "5");
    expect(screen.getByText(/every 5th row of rows 1-30/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All rows" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(rows()).toBeUndefined();
  });

  it("half-typed text stays in the box, a first digit below the minimum reverts on commit, an inverted range is refused with a status", async () => {
    await open();
    for (const half of ["1.", "-", "2e"]) {
      fireEvent.change(field("First row of this curve"), { target: { value: half } });
      expect(field("First row of this curve").value).toBe(half);
    }
    type("First row of this curve", "0"); // below the minimum of 1: reverts, writes nothing
    expect(field("First row of this curve").value).toBe("");
    type("First row of this curve", "10");
    type("Last row of this curve", "4"); // before the first row
    expect(useApp.getState().status).toMatch(/last row is before the first/);
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(rows()).toEqual({ from: 9 });
  });

  it("is disabled, with the reason, on a layout that draws every row of its panels", async () => {
    useApp.setState({ statMode: true });
    await open();
    expect(field("First row of this curve").disabled).toBe(true);
    expect(screen.getByText(/Not available: statistics and polar plots draw their own rows/)).toBeInTheDocument();
  });

  it("rows inserted above move the stored rows, rows deleted above too, and a deleted-away curve draws every row again", () => {
    useApp.setState({ seriesStyles: { 0: { rows: { from: 20, to: 23 } }, 1: { width: 2 } } });
    shiftRowRangesForInsert("d1", 0, 3);
    expect(rows()).toEqual({ from: 23, to: 26 });
    shiftRowRangesForDelete("d1", new Set([0, 1]));
    expect(rows()).toEqual({ from: 21, to: 24 });
    shiftRowRangesForDelete("d1", new Set([21, 22, 23, 24]));
    expect(rows()).toBeUndefined();
    expect(useApp.getState().seriesStyles[1]).toEqual({ width: 2 });
    expect(useApp.getState().status).toMatch(/curve's own rows were cleared/);
  });
});
