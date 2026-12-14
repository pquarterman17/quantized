// The Axis popup's "Include zero" row (owner decision 2026-12-13): shown on a Y axis that carries plain bars, ON until switched off, and
// stored (`AxisFormat.includeZero: false`) only when off.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[9.9, 1], [10.4, 2], [10.1, 3]], labels: ["A", "B"], units: ["", ""], metadata: {} } };

const open = (over: Record<string, unknown>) => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot", ...over });
  openFigureDialog({ kind: "axis", axis: "y" });
  render(<FigureDialogs />);
};

describe("Axis popup: Include zero", () => {
  beforeEach(() => useFigureDialog.setState({ open: null }));

  it("is absent on a line plot", () => {
    open({ yKeys: [0] });
    expect(screen.queryByRole("checkbox", { name: "Y axis Include zero" })).toBeNull();
  });

  it("is on a bar plot, ticked until the user unticks it, and OK stores only the deviation", () => {
    open({ yKeys: [0], seriesStyles: { 0: { bars: true } } });
    const box = screen.getByRole("checkbox", { name: "Y axis Include zero" }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().yFmt).not.toHaveProperty("includeZero");
  });

  it("unticked and applied, the format says includeZero false", () => {
    open({ yKeys: [0], seriesStyles: { 0: { bars: true } } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Y axis Include zero" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().yFmt.includeZero).toBe(false);
  });

  it("is absent when the bars are a stack (it always stands on zero)", () => {
    open({ yKeys: [0, 1], seriesStyles: { 0: { bars: true, stack: true }, 1: { bars: true, stack: true } } });
    expect(screen.queryByRole("checkbox", { name: "Y axis Include zero" })).toBeNull();
  });
});
