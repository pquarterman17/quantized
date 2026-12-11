// A double-click on a NUMBER tick label opens the Axis popup on its Tick labels tab (Origin's behaviour, owner decision 2026-12-06);
// the rest of the band, and a text drawn in it, are as before. Covers X, Y, Y2, the top X axis, a turned plot, one panel of an imported
// page and the statistics stage, through the real hit tests and the real popup (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text").
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FigureDialogs from "../overlays/figuredialogs/FigureDialogs";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { newExtraYAxis } from "../../lib/multiY";
import { useFigureDialog } from "../../store/figureDialogs";
import { useParamDialog } from "../../store/paramDialog";
import { useApp } from "../../store/useApp";
import { onTickLabels, openAxisAt } from "./axisAtPoint";
import { spatialPanelHit } from "./spatialPanelHit";

vi.mock("../../lib/api/figureRenderInfo", () => ({ fetchFigureFonts: () => Promise.resolve({ families: [], aliases: {} }) }));

const over = { left: 100, right: 500, top: 50, bottom: 300 };
const root = { left: 0, right: 560, top: 0, bottom: 400 };

/** A `.uplot` whose `.u-axis` strips (the bands of the numbers) sit where uPlot draws them: the title is outside every strip. */
function chart(strips: [number, number, number, number][]): HTMLElement {
  const el = document.createElement("div");
  for (const [left, top, right, bottom] of strips) {
    const a = el.appendChild(document.createElement("div"));
    a.className = "u-axis";
    a.getBoundingClientRect = () => ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON() {} }) as DOMRect;
  }
  return el;
}
// bottom (X) strip, left (Y) strip, right (Y2) strip, top strip
const upright = (top = false) => chart([[100, 300, 500, 335], [58, 50, 100, 300], [500, 50, 542, 300], ...(top ? ([[100, 15, 500, 50]] as [number, number, number, number][]) : [])]);
const opened = () => useFigureDialog.getState().open;

beforeEach(() => useFigureDialog.setState({ open: null }));

describe("a double-click on a number tick label of an X-Y plot", () => {
  it.each([
    ["X", 300, 320, "x"],
    ["Y", 80, 150, "y"],
    ["Y2", 520, 150, "y2"],
  ] as const)("%s: opens the %s popup on its Tick labels tab", (_n, x, y, axis) => {
    openAxisAt(over, root, x, y, true, upright());
    expect(opened()).toEqual({ kind: "axis", axis, tab: "labels" });
  });
  it("the title band beyond the numbers, and a click inside the plot, keep the popup's first tab (or nothing)", () => {
    openAxisAt(over, root, 300, 375, true, upright()); // under the strip: the X title's band
    expect(opened()).toEqual({ kind: "axis", axis: "x" });
    useFigureDialog.setState({ open: null });
    openAxisAt(over, root, 300, 150, true, upright());
    expect(opened()).toBeNull();
  });
  it("the top X axis' numbers open the X popup on its Tick labels tab; a plot without one opens nothing there", () => {
    openAxisAt(over, root, 300, 30, false, upright(true));
    expect(opened()).toEqual({ kind: "axis", axis: "x", tab: "labels" });
    useFigureDialog.setState({ open: null });
    openAxisAt(over, root, 300, 30, false, upright());
    expect(opened()).toBeNull();
  });
  it("a turned plot: its numbers sit on the axis drawn there", () => {
    openAxisAt(over, root, 300, 320, false, upright(), true);
    expect(opened()).toEqual({ kind: "axis", axis: "y", tab: "labels" });
    openAxisAt(over, root, 80, 150, false, upright(), true);
    expect(opened()).toEqual({ kind: "axis", axis: "x", tab: "labels" });
  });
  it("onTickLabels ignores a strip with no size (an axis that is not drawn)", () => {
    expect(onTickLabels(chart([[0, 0, 0, 0]]), 0, 0)).toBe(false);
    expect(onTickLabels(upright(), 300, 320)).toBe(true);
  });
});

describe("one panel of an imported page", () => {
  it("an axis hit carries the Tick labels tab when it is on the numbers, none when it is not", async () => {
    const panel = { rows: [], curves: [] } as never;
    const el = upright();
    expect(await spatialPanelHit(undefined, panel, over, root, 80, 150, el)).toEqual({ axis: "y", tab: "labels" });
    expect(await spatialPanelHit(undefined, panel, over, root, 300, 375, el)).toEqual({ axis: "x" });
    expect(await spatialPanelHit(undefined, panel, over, root, 80, 150)).toEqual({ axis: "y" }); // no chart element: as before
  });
});

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["A"], units: [""], metadata: {} } };
const tabOf = () => screen.getByRole("tab", { selected: true }).textContent;

describe("the Axis popup lands on the tab it was asked for", () => {
  beforeEach(() => {
    cleanup();
    useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
  });
  it("Tick labels on an X-Y plot; the first tab when none is asked for", async () => {
    useFigureDialog.setState({ open: { kind: "axis", axis: "x", tab: "labels" } });
    render(<FigureDialogs />);
    await waitFor(() => expect(tabOf()).toBe("Labels"));
    expect(screen.getByRole("checkbox", { name: "X axis Show tick labels" })).toBeEnabled();
    cleanup();
    useFigureDialog.setState({ open: { kind: "axis", axis: "x" } });
    render(<FigureDialogs />);
    await waitFor(() => expect(tabOf()).toBe("Scale & text"));
  });
  it("a Tick labels tab that is greyed out (statistics plot, imported panel) opens the first tab instead", async () => {
    useApp.setState({ statMode: true, statPicks: { mode: "box" } } as never);
    useFigureDialog.setState({ open: { kind: "axis", axis: "y", tab: "labels" } });
    render(<FigureDialogs />);
    await waitFor(() => expect(tabOf()).toBe("Scale & text"));
  });
});

describe("a double-click on the numbers of a Y3 axis", () => {
  it("opens its dialog focused on the Tick labels field; its title band keeps the first field", () => {
    const two: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1, 4], [2, 5], [3, 6]], labels: ["A", "B"], units: ["", ""], metadata: {} } };
    useApp.setState({ ...defaultPlotView(), datasets: [two], activeId: "d", yKeys: [0, 1], yAxes: [newExtraYAxis()], yAxisOf: { 1: 3 }, history: [], future: [], status: "", stageTab: "plot" } as never);
    const el = chart([[100, 300, 500, 335], [58, 50, 100, 300], [500, 50, 542, 300]]);
    const wide = { ...root, right: 600 }; // the one right-hand strip is Y3 (no Y2 is drawn)
    openAxisAt(over, wide, 520, 150, false, el);
    expect(useParamDialog.getState().title).toBe("Y3 Axis");
    expect(useParamDialog.getState().focusKey).toBe("format");
    useParamDialog.getState().close();
    openAxisAt(over, wide, 570, 150, false, chart([[100, 300, 500, 335], [58, 50, 100, 300], [500, 50, 542, 300]]));
    expect(useParamDialog.getState().focusKey).toBeNull();
    useParamDialog.getState().close();
  });
});
