// Switching a window between an X-Y plot and a statistics plot, through the real store action, the plot-type gallery's
// switch, a real save and reopen, undo, and a duplicated window: the range, step and typed titles stay with the plot they
// were typed for, in the window's own `axesParked` (never in a module map); the look settings travel.
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { applyPlotType } from "./figureDialogActions";
import { sanitizeParked } from "./statAxisFields";
import type { Dataset } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import { plotWindowView } from "../store/windowDocuments";
import { useApp } from "../store/useApp";

const DS: Dataset = { id: "sw", name: "s.csv", data: { time: [0, 1, 2], values: [[1, 2], [3, 4], [5, 6]], labels: ["a", "b"], units: ["", ""], metadata: {} } };
const st = () => useApp.getState();
/** The window's switch: the store action, then the lazy half that swaps the settings. */
const loaded = () => act(async () => { await import("./statAxisFields"); await new Promise((r) => setTimeout(r)); });
const setStat = async (on: boolean) => { act(() => st().setStatMode(on)); await loaded(); };
const XY = { yLim: [0, 100] as [number, number], yStep: 20, xLim: [1, 2] as [number, number], yAxisLabel: "Voltage", xAxisLabel: "Time" };

beforeEach(() => {
  const init = useApp.getInitialState();
  useApp.setState({ ...init, datasets: [DS], activeId: "sw", yKeys: [0], statMode: false, history: [], future: [] } as never);
});

describe("range, step and titles belong to one plot", () => {
  it("an X-Y range is not drawn on a statistics plot's value axis, and comes back with the X-Y plot", async () => {
    useApp.setState({ ...XY, yFmt: { mode: "fixed", digits: 3 }, showGrid: false } as never);
    await setStat(true);
    expect(st()).toMatchObject({ yLim: null, yStep: null, xLim: null, yAxisLabel: "", xAxisLabel: "" });
    expect(st().axesParked).toMatchObject(XY); // parked in the window's own view
    expect(st().yFmt).toEqual({ mode: "fixed", digits: 3 }); // a look setting travels
    expect(st().showGrid).toBe(false);
    useApp.setState({ yLim: [0, 5], yAxisLabel: "Counts" } as never); // typed for the statistics plot
    await setStat(false);
    expect(st()).toMatchObject(XY);
    expect(st().axesParked).toMatchObject({ yLim: [0, 5], yAxisLabel: "Counts" });
    await setStat(true);
    expect(st()).toMatchObject({ yLim: [0, 5], yAxisLabel: "Counts" }); // the statistics plot's own come back too
  });
  it("nothing parked when the graph being left has nothing typed", async () => {
    await setStat(true);
    expect(st().axesParked).toBeUndefined();
  });
  it("a switch that changes nothing writes nothing", async () => {
    useApp.setState({ yLim: [0, 100] } as never);
    await setStat(false);
    expect(st().yLim).toEqual([0, 100]);
    expect(st().axesParked).toBeUndefined();
  });
  it("two quick switches, before the lazy half has run, end where they began", async () => {
    useApp.setState({ ...XY } as never);
    act(() => { st().setStatMode(true); st().setStatMode(false); });
    await loaded();
    expect(st()).toMatchObject({ statMode: false, ...XY });
    await setStat(true);
    expect(st()).toMatchObject({ yLim: null, yAxisLabel: "" });
  });
  it("the lazy half leaves another window alone that got the focus meanwhile", async () => {
    useApp.setState({ ...XY } as never);
    act(() => { st().setStatMode(true); useApp.setState({ focusedWindowId: "other" } as never); });
    await loaded();
    expect(st()).toMatchObject(XY);
  });
  it("the plot-type gallery's switch does the same", () => {
    useApp.setState({ ...XY } as never);
    applyPlotType("box");
    expect(st()).toMatchObject({ statMode: true, yLim: null, yAxisLabel: "" });
    applyPlotType("line");
    expect(st()).toMatchObject({ statMode: false, ...XY });
  });
});

describe("the parked side lives in the window, so it follows the window", () => {
  it("survives a save and reopen in statistics mode, and the switch back gives the X-Y plot its settings", async () => {
    useApp.setState({ ...XY } as never);
    await setStat(true);
    const text = serializeWorkspace({ ...st(), plotWindows: st().windowsForSave() });
    useApp.setState(useApp.getInitialState(), true);
    st().loadWorkspace(parseWorkspace(text));
    expect(st()).toMatchObject({ statMode: true, yLim: null, yAxisLabel: "" });
    await setStat(false);
    expect(st()).toMatchObject(XY);
  });
  it("another project that reuses the window id gets none of the first one's settings", async () => {
    useApp.setState({ ...XY } as never);
    await setStat(true);
    const id = st().focusedWindowId;
    const other = useApp.getInitialState();
    useApp.setState(other, true);
    useApp.setState({ ...other, datasets: [DS], activeId: "sw", focusedWindowId: id } as never);
    await setStat(true);
    await setStat(false);
    expect(st()).toMatchObject({ yLim: null, yAxisLabel: "", xAxisLabel: "" });
  });
  it("one undo step takes the switch back, settings and all, even though the zoom normally survives an undo", async () => {
    useApp.setState({ ...XY } as never);
    await setStat(true);
    act(() => st().undo());
    expect(st()).toMatchObject({ statMode: false, ...XY });
    expect(st().axesParked).toBeUndefined();
  });
  it("a duplicated window carries the parked settings", async () => {
    useApp.setState({ ...XY } as never);
    await setStat(true);
    const from = st().focusedWindowId!;
    act(() => { st().duplicateWindow(from); });
    const copy = st().plotWindows.find((w) => w.id !== from && w.kind === "plot")!;
    expect(plotWindowView(copy).axesParked).toMatchObject(XY);
  });
});

describe("a parked side read from a file is validated", () => {
  it("keeps what is usable and blanks the rest", () => {
    expect(sanitizeParked({ xLim: [3, "x"], yLim: [0, 4], yStep: -3, xStep: 2, xAxisLabel: 7, yAxisLabel: "ok", junk: 1 })).toEqual({
      xLim: null, yLim: [0, 4], xStep: 2, yStep: null, xAxisLabel: "", yAxisLabel: "ok",
    });
    expect(sanitizeParked("nope")).toEqual({ xLim: null, yLim: null, xStep: null, yStep: null, xAxisLabel: "", yAxisLabel: "" });
  });
});
