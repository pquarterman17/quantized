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

const ridge = (extra: Record<string, unknown> = {}) => ({ statMode: true, statPicks: { mode: "ridgeline" as const, dist2Extra: { ridgeMin: 2, ridgeMax: 9, ...extra } } });
const auto = (axis: "X" | "Y") => screen.getByRole("button", { name: `${axis} axis Auto range` });

describe("Axis popup on a ridgeline", () => {
  it("shows the stage's min and max as the X range, end by end under a typed one", () => {
    useApp.setState(ridge());
    open("x");
    expect(field("X axis From").value).toBe("2");
    expect(field("X axis To").value).toBe("9");
    cleanup();
    useApp.setState({ ...ridge({ ridgeMax: undefined }), xLim: [null, 12] });
    open("x");
    expect(field("X axis From").value).toBe("2");
    expect(field("X axis To").value).toBe("12");
  });

  it("an untouched seed stays out of the view's own range; a typed end is kept there", () => {
    useApp.setState(ridge());
    open("x");
    fireEvent.change(field("X axis Major increment"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xLim).toBeNull();
    fireEvent.change(field("X axis To"), { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xLim).toEqual([2, 11]);
  });

  it("Auto drops the stage's min and max, and undo takes them back", () => {
    useApp.setState({ ...ridge({ ridgeCut: 3 }), xLim: [1, 5] });
    open("x");
    fireEvent.click(auto("X"));
    expect(field("X axis From").value).toBe("");
    expect(field("X axis To").value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const s = useApp.getState();
    expect(s.xLim).toBeNull();
    expect(s.statPicks.dist2Extra).toEqual({ ridgeCut: 3 }); // the other ridgeline fields stay
    expect(field("X axis From").value).toBe(""); // the popup reads back what is drawn: automatic
    useApp.getState().undo();
    expect(useApp.getState().xLim).toEqual([1, 5]);
    expect(useApp.getState().statPicks.dist2Extra).toMatchObject({ ridgeMin: 2, ridgeMax: 9, ridgeCut: 3 });
  });
});

describe("Auto on an imported page's value range", () => {
  it("returns a range typed over the page's own to automatic, not to the page's range", () => {
    useApp.setState({ ...page("box"), yLim: [0, 5] });
    open("y");
    expect(field("Y axis From").value).toBe("0");
    fireEvent.click(auto("Y"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const s = useApp.getState();
    expect(s.yLim).toBeNull();
    expect(s.statPicks.valueRange).toBeUndefined(); // the page's saved range is dropped: automatic
    expect(s.statPicks.dist2Extra).toMatchObject({ yTitle: "Response (a.u.)" }); // its titles stay
    expect(field("Y axis From").value).toBe("");
    expect(screen.queryByRole("button", { name: "Y axis Auto range" })).toBeNull(); // nothing left to drop
  });

  it("is offered only where the page seeds a range, and a typed value after Auto keeps the range", () => {
    useApp.setState(page("histogram"));
    open("y");
    expect(screen.queryByRole("button", { name: "Y axis Auto range" })).toBeNull();
    cleanup();
    useApp.setState(page("bar"));
    open("y");
    fireEvent.click(auto("Y"));
    fireEvent.change(field("Y axis From"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().statPicks.valueRange).toEqual([-2, 12]); // From was typed again: the range is edited, not dropped
    expect(useApp.getState().yLim).toEqual([1, null]); // the page still seeds the other end
  });
});
