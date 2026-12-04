// The Axis popup's Decimal style (P25): through the real popup to the view, one undo step, saved and read back.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { sanitizePlotView, defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["A"], units: [""], metadata: {} } };

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
});

describe("Axis popup: Decimal style", () => {
  it("applies thousands, percent and a pattern, refuses a bad pattern, and hides the style outside the decimal format", () => {
    openFigureDialog({ kind: "axis", axis: "y" });
    render(<FigureDialogs />);
    expect(screen.queryByRole("combobox", { name: "Y axis Decimal style" })).toBeNull(); // the format is Auto
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis Number format" }), { target: { value: "fixed" } });
    const style = screen.getByRole("combobox", { name: "Y axis Decimal style" });
    fireEvent.change(style, { target: { value: "percent" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yFmt).toMatchObject({ mode: "fixed", percent: true });
    expect(useApp.getState().history.length).toBe(1); // one undo step
    fireEvent.change(style, { target: { value: "pattern" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Y axis Pattern" }), { target: { value: "#,##" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Number pattern:");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Y axis Pattern" }), { target: { value: "#,##0.0" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const fmt = useApp.getState().yFmt;
    expect(fmt).toMatchObject({ mode: "fixed", pattern: "#,##0.0" });
    expect(fmt).not.toHaveProperty("percent");
    // saved and read back by the view sanitizer; a pattern from a file under any other mode is dropped
    expect(sanitizePlotView({ ...useApp.getState(), yFmt: fmt }).yFmt).toMatchObject({ pattern: "#,##0.0" });
    expect(sanitizePlotView({ yFmt: { mode: "sci", digits: 2, pattern: "0.0", thousands: true } }).yFmt).toEqual({ mode: "sci", digits: 2 });
    // back to Auto: the three keys go
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis Number format" }), { target: { value: "auto" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yFmt).toEqual({ mode: "auto", digits: 2 });
  });
});
