// An imported statistics page keeps its decoded titles and Y range in `StatPicks.dist2Extra` / `valueRange`; the Axis popup reads them
// through (`lib/statPageAxes`), so it shows what the page draws, and a typed value is written to the view's own field, which wins.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1, 2], [2, 3], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} } };

const page = (mode: "box" | "bar" | "histogram") => ({
  statMode: true,
  statPicks: { mode, valueRange: [-2, 12] as [number, number], dist2Extra: { xTitle: "Dose (mg)", yTitle: "Response (a.u.)" } },
});

beforeEach(() => {
  cleanup();
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot", statMode: false });
});

const open = (axis: "x" | "y") => {
  openFigureDialog({ kind: "axis", axis });
  render(<FigureDialogs />);
};
const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;

describe("Axis popup on an imported statistics page", () => {
  it("shows the page's Y range and titles, where the view's own fields hold none", () => {
    useApp.setState(page("box"));
    open("y");
    expect(field("Y axis From").value).toBe("-2");
    expect(field("Y axis To").value).toBe("12");
    expect(field("Y axis title").value).toBe("Response (a.u.)");
    cleanup();
    open("x");
    expect(field("X axis title").value).toBe("Dose (mg)");
  });

  it("shows only what the plot type draws: a histogram titles its X, not its Y, and has no seeded range", () => {
    useApp.setState(page("histogram"));
    open("y");
    expect(field("Y axis title").value).toBe("");
    expect(field("Y axis From").value).toBe("");
    cleanup();
    open("x");
    expect(field("X axis title").value).toBe("Dose (mg)");
  });

  it("keeps the view's own value over the page's, end by end", () => {
    useApp.setState({ ...page("bar"), yLim: [null, 20], yAxisLabel: "Mine" });
    open("y");
    expect(field("Y axis From").value).toBe("-2");
    expect(field("Y axis To").value).toBe("20");
    expect(field("Y axis title").value).toBe("Mine");
  });

  it("an untouched seed is not copied into the view; a typed one is, and undo takes it back", () => {
    useApp.setState(page("box"));
    open("y");
    fireEvent.change(field("Y axis Major increment"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yStep).toBe(2);
    expect(useApp.getState().yLim).toBeNull(); // the page keeps drawing from its own window
    expect(useApp.getState().yAxisLabel).toBe("");
    fireEvent.change(field("Y axis To"), { target: { value: "9" } });
    fireEvent.change(field("Y axis title"), { target: { value: "Mean response" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yLim).toEqual([-2, 9]);
    expect(useApp.getState().yAxisLabel).toBe("Mean response");
    useApp.getState().undo();
    expect(useApp.getState().yLim).toBeNull();
  });

  it("a window that is not an imported statistics page is read as before", () => {
    useApp.setState({ statMode: false, statPicks: page("box").statPicks });
    open("y");
    expect(field("Y axis From").value).toBe("");
    expect(field("Y axis title").value).toBe("");
  });
});
