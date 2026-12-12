// The Y2 tab of the Axis popup on a box / violin plot (F-986): the right-hand value axis' columns, range, step and title, written to
// the SAME `StatPicks.dist2Extra` keys the stage's tray control writes (one state), as one undo step.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1, 2, 3], [2, 3, 4], [3, 4, 5]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} } };

beforeEach(() => {
  cleanup();
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", yKeys: [0, 1, 2], history: [], future: [], status: "", stageTab: "plot", statMode: true, statPicks: { mode: "box" } });
});

const open = (axis: "x" | "y" | "y2" = "y2") => {
  openFigureDialog({ kind: "axis", axis });
  render(<FigureDialogs />);
};
const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;
const extra = () => useApp.getState().statPicks.dist2Extra;

describe("Axis popup, Y2 of a box plot", () => {
  it("offers the Y2 tab with the plotted columns, and writes the tray's keys on Apply", () => {
    open();
    expect(screen.getByRole("radio", { name: "Y2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "B on the right axis" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "C on the right axis" }));
    fireEvent.change(field("Y2 (right) axis From"), { target: { value: "-0.1" } });
    fireEvent.change(field("Y2 (right) axis To"), { target: { value: "0.9" } });
    fireEvent.change(field("Y2 (right) axis Major increment"), { target: { value: "0.1" } });
    fireEvent.change(field("Y2 (right) axis Title"), { target: { value: "Right title" } });
    expect(extra()).toBeUndefined(); // nothing is written before Apply
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(extra()).toMatchObject({ rightCols: [1, 2], rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "Right title" });
  });

  it("reads what the tray control stored (one source of truth), and clearing the columns clears every key", () => {
    useApp.setState({ statPicks: { mode: "violin", dist2Extra: { rightCols: [2], rightRange: [0.2, 0.7], rightStep: 0.1, rightTitle: "R" } } });
    open();
    expect((screen.getByRole("checkbox", { name: "C on the right axis" }) as HTMLInputElement).checked).toBe(true);
    expect(field("Y2 (right) axis From").value).toBe("0.2");
    expect(field("Y2 (right) axis Title").value).toBe("R");
    fireEvent.click(screen.getByRole("checkbox", { name: "C on the right axis" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(extra()).toBeUndefined();
  });

  it("refuses half a range and a step without one, writing nothing", () => {
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "B on the right axis" }));
    fireEvent.change(field("Y2 (right) axis From"), { target: { value: "1" } });
    expect(screen.getByRole("alert").textContent).toMatch(/both From and To/);
    expect((screen.getByRole("button", { name: "Apply" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field("Y2 (right) axis To"), { target: { value: "0.5" } });
    expect(screen.getByRole("alert").textContent).toMatch(/above From/);
    expect(extra()).toBeUndefined();
  });

  it("the Apply is one undo step", () => {
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "B on the right axis" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().history.length).toBe(1);
  });

  it("is not offered on a plot with no value axis to split (a histogram), where Y2 stays absent", () => {
    useApp.setState({ statPicks: { mode: "histogram" } });
    open("y");
    expect(screen.queryByRole("radio", { name: "Y2" })).toBeNull();
  });
});
