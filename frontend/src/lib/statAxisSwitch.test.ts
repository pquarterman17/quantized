// Switching a window between an X-Y plot and a statistics plot, through the real store action and the gallery's plot-type
// switch: the range, step and typed titles stay with the plot they were typed for; the look settings travel.
import { beforeEach, describe, expect, it } from "vitest";
import { act } from "@testing-library/react";

import { applyPlotType } from "./figureDialogActions";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const DS: Dataset = { id: "sw", name: "s.csv", data: { time: [0, 1, 2], values: [[1, 2], [3, 4], [5, 6]], labels: ["a", "b"], units: ["", ""], metadata: {} } };
const st = () => useApp.getState();
/** The window's switch: the store action, then the lazy half that swaps the settings. */
const setStat = async (on: boolean) => { await act(async () => { st().setStatMode(on); await import("./statAxisSwitch"); }); };
let n = 0; // each test is its own window: the kept settings are per window

beforeEach(() => {
  const init = useApp.getInitialState();
  useApp.setState({ ...init, datasets: [DS], activeId: "sw", yKeys: [0], statMode: false, history: [], future: [], focusedWindowId: `w-${++n}` } as never);
});

describe("range, step and titles belong to one plot", () => {
  it("an X-Y range is not drawn on a statistics plot's value axis, and comes back with the X-Y plot", async () => {
    useApp.setState({ yLim: [0, 100], yStep: 20, xLim: [1, 2], yAxisLabel: "Voltage", xAxisLabel: "Time", yFmt: { mode: "fixed", digits: 3 }, showGrid: false } as never);
    await setStat(true);
    expect(st()).toMatchObject({ yLim: null, yStep: null, xLim: null, yAxisLabel: "", xAxisLabel: "" });
    expect(st().yFmt).toEqual({ mode: "fixed", digits: 3 }); // a look setting travels
    expect(st().showGrid).toBe(false);
    useApp.setState({ yLim: [0, 5], yAxisLabel: "Counts" } as never); // typed for the statistics plot
    await setStat(false);
    expect(st()).toMatchObject({ yLim: [0, 100], yStep: 20, xLim: [1, 2], yAxisLabel: "Voltage", xAxisLabel: "Time" });
    await setStat(true);
    expect(st()).toMatchObject({ yLim: [0, 5], yAxisLabel: "Counts" }); // and the statistics plot's own come back too
  });
  it("one undo step takes the switch back, settings and all", async () => {
    useApp.setState({ yLim: [0, 100], yAxisLabel: "Voltage" } as never);
    await setStat(true);
    st().undo();
    expect(st()).toMatchObject({ statMode: false, yLim: [0, 100], yAxisLabel: "Voltage" });
  });
  it("the plot-type gallery's switch does the same", () => {
    useApp.setState({ yLim: [0, 100], yAxisLabel: "Voltage" } as never);
    applyPlotType("box");
    expect(st()).toMatchObject({ statMode: true, yLim: null, yAxisLabel: "" });
    applyPlotType("line");
    expect(st()).toMatchObject({ statMode: false, yLim: [0, 100], yAxisLabel: "Voltage" });
  });
  it("a switch that changes nothing writes nothing", async () => {
    useApp.setState({ yLim: [0, 100] } as never);
    await setStat(false);
    expect(st().yLim).toEqual([0, 100]);
  });
});
