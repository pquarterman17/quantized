// The axis popup's break table, through the real popup and store: every break as a row, typed gap / share / step saved with
// the break, one undo step, and the fields that do nothing somewhere are disabled with the reason.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

const sweep: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2, 3], values: [[1, 5], [2, 6], [3, 7], [4, 8]], labels: ["A", "B"], units: ["", ""], metadata: {} } };

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), composition: null, datasets: [sweep], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
});

const type = (name: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

describe("axis popup break table", () => {
  it("edits all breaks with gap, share and own step in one undo step, and reads them back", () => {
    openFigureDialog({ kind: "axis", axis: "y" });
    const { unmount } = render(<FigureDialogs />);
    type("Y axis Break from", "3");
    type("Y axis Break to", "6");
    type("Y axis Break 1 Gap %", "10");
    fireEvent.click(screen.getByRole("button", { name: "Add break" }));
    type("Y axis Break 2 from", "20");
    type("Y axis Break 2 to", "30");
    type("Y axis Break 2 After %", "40");
    type("Y axis Break 2 Step", "5");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const { yFmt, history } = useApp.getState();
    expect(yFmt.breaks).toEqual([[3, 6], [20, 30]]);
    expect(yFmt.breakLook).toEqual({ rows: [{ at: 3, gap: 10 }, { at: 20, share: 40, step: 5 }] });
    expect(history).toHaveLength(1);
    unmount();
    openFigureDialog({ kind: "axis", axis: "y" });
    render(<FigureDialogs />);
    expect(screen.getByRole("textbox", { name: "Y axis Break 2 After %" })).toHaveValue("40");
    expect(screen.getByRole("textbox", { name: "Y axis Break 1 Gap %" })).toHaveValue("10");
    fireEvent.click(screen.getByRole("button", { name: "Y axis Remove break 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yFmt.breaks).toEqual([[3, 6]]);
  });

  it("refuses values the plot cannot draw before Apply", () => {
    openFigureDialog({ kind: "axis", axis: "y" });
    render(<FigureDialogs />);
    type("Y axis Break from", "3");
    type("Y axis Break to", "6");
    type("Y axis Break 1 Gap %", "60");
    expect(screen.getByRole("alert")).toHaveTextContent("Gap must be above 0 and at most 30 percent.");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("X breaks as one axis only when asked: the table appears, the saved key says so", () => {
    openFigureDialog({ kind: "axis", axis: "x" });
    render(<FigureDialogs />);
    expect(screen.queryByRole("textbox", { name: /Break from/ })).toBeNull();
    expect(screen.getByText(/Break x-axis at gaps/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "X Break as one axis" }));
    type("X axis Break from", "1");
    type("X axis Break to", "2");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt.breaks).toEqual([[1, 2]]);
    expect(useApp.getState().xFmt.breakLook).toEqual({ one: true });
  });

  it("the look fields and the X choice are disabled with the reason on a multi-panel layout", () => {
    useApp.setState({ composition: { kind: "break" } as never });
    openFigureDialog({ kind: "axis", axis: "y" });
    render(<FigureDialogs />);
    const gap = screen.getByRole("textbox", { name: "Y axis Break 1 Gap %" });
    expect(gap).toBeDisabled();
    expect(gap.getAttribute("title")).toMatch(/multi-panel/);
    expect(screen.getByRole("textbox", { name: "Y axis Break from" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "X" }));
    expect(screen.getByRole("checkbox", { name: "X Break as one axis" })).toBeDisabled();
  });

  it("X cannot break as one axis on horizontal bars: disabled with the reason", () => {
    useApp.setState({ seriesStyles: { 0: { bars: "horizontal" } } });
    openFigureDialog({ kind: "axis", axis: "x" });
    render(<FigureDialogs />);
    const one = screen.getByRole("checkbox", { name: "X Break as one axis" });
    expect(one).toBeDisabled();
    expect(one.closest("label")?.getAttribute("title")).toMatch(/horizontal bars/);
  });
});
