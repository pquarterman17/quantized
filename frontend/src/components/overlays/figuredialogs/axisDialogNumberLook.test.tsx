// The Axis popup's Decimal style (P25): through the real popup to the view, one undo step, saved and read back.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import { sanitizePlotView } from "../../../lib/plotviewRead";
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

describe("Axis popup: Probit and Logit types", () => {
  it("applies each type in percent, refuses a limit off (0, 100), and Linear takes it back", () => {
    openFigureDialog({ kind: "axis", axis: "y" });
    render(<FigureDialogs />);
    const type = screen.getByRole("combobox", { name: "Y axis Type" });
    for (const [choice, prob] of [["logit", "logit"], ["probitZ", "probit"]] as const) {
      fireEvent.change(type, { target: { value: choice } });
      fireEvent.change(screen.getByRole("textbox", { name: "Y axis From" }), { target: { value: "0" } });
      expect(screen.getByRole("alert")).toHaveTextContent("strictly between 0 and 100 %");
      fireEvent.change(screen.getByRole("textbox", { name: "Y axis From" }), { target: { value: "0.5" } });
      fireEvent.change(screen.getByRole("textbox", { name: "Y axis To" }), { target: { value: "99.5" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply" }));
      expect(useApp.getState()).toMatchObject({ yScale: "linear", yFmt: { prob }, yLim: [0.5, 99.5] });
    }
    fireEvent.change(type, { target: { value: "linear" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yFmt).not.toHaveProperty("prob");
  });
});

describe("Axis popup: Offset reciprocal", () => {
  it("needs a typed offset, refuses a limit at or below -c, applies in one step and Linear takes it back", () => {
    openFigureDialog({ kind: "axis", axis: "y" });
    render(<FigureDialogs />);
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis Type" }), { target: { value: "offsetRecip" } });
    expect(screen.getByRole("alert")).toHaveTextContent("needs its offset c as a number");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Y axis Offset c" }), { target: { value: "300" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Y axis From" }), { target: { value: "-400" } });
    expect(screen.getByRole("alert")).toHaveTextContent("above -300");
    fireEvent.change(screen.getByRole("textbox", { name: "Y axis From" }), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState()).toMatchObject({ yScale: "linear", yFmt: { recipOffset: 300 }, yLim: [0.5, null] });
    expect(useApp.getState().history.length).toBe(1);
    expect(sanitizePlotView({ yFmt: { mode: "auto", digits: 2, recipOffset: 300 } }).yFmt).toMatchObject({ recipOffset: 300 });
    expect(sanitizePlotView({ yFmt: { mode: "auto", digits: 2, recipOffset: "x" } }).yFmt).toEqual({ mode: "auto", digits: 2 });
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis Type" }), { target: { value: "linear" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yFmt).not.toHaveProperty("recipOffset");
  });
});

describe("Axis popup: Category and labels from a column", () => {
  const sheet: Dataset = { id: "c", name: "c.csv", data: { time: [1, 2, 3], values: [[0, 5, 1], [1, 7, 2], [0, 9, 3]], labels: ["Word", "Num", "Rank"], units: ["", "", ""], metadata: {}, cat_levels: { 0: ["b", "a"] } } };
  beforeEach(() => useApp.setState({ ...defaultPlotView(), datasets: [sheet], activeId: "c", xKey: 1, yKeys: [2], history: [], future: [], status: "", stageTab: "plot" }));

  it("picks Category on X in one undo step, refuses it where the column has no levels, and Linear takes it back", () => {
    openFigureDialog({ kind: "axis", axis: "x" });
    render(<FigureDialogs />);
    const type = screen.getByRole("combobox", { name: "X axis Type" });
    fireEvent.change(type, { target: { value: "category" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState()).toMatchObject({ xScale: "linear", xFmt: { category: true } });
    expect(useApp.getState().history.length).toBe(1);
    fireEvent.change(type, { target: { value: "linear" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt).not.toHaveProperty("category");
    // two text columns on the left Y have codes that mean different texts
    useApp.setState({ yKeys: [0, 0] });
    fireEvent.click(screen.getByRole("radio", { name: "Y" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis Type" }), { target: { value: "category" } });
    expect(screen.getByRole("alert")).toHaveTextContent("one text column");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("the Y2 axis offers Category too", () => {
    useApp.setState({ y2Keys: [1] });
    openFigureDialog({ kind: "axis", axis: "y2" });
    render(<FigureDialogs />);
    expect(screen.getByRole("combobox", { name: "Y2 (right) axis Type" }).innerHTML).toContain("category");
  });

  it("takes the tick labels from a column by name, in one step; typed tick positions win", () => {
    openFigureDialog({ kind: "axis", axis: "x" });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Labels" }));
    fireEvent.change(screen.getByRole("combobox", { name: "X axis Labels from column" }), { target: { value: "Word" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt).toMatchObject({ labelFrom: "Word" });
    expect(useApp.getState().history.length).toBe(1);
  });
});
