// The Frame rows of the axis popup on a single plot, through the real popup: tick it, give a colour and a width, Apply writes
// `PlotView.plotFrame` in one undo step; the rows are not there where the stage cannot draw a frame (statistics, stack, polar,
// small multiples, an imported page); and the top X title's colour and angle ride in the same popup.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

vi.mock("../../../lib/api/figureRenderInfo", () => ({ fetchFigureFonts: () => Promise.resolve({ families: [], aliases: {} }) }));

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1, 2], [2, 3], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} } };

beforeEach(() => {
  cleanup();
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
});

const open = () => {
  openFigureDialog({ kind: "axis", axis: "x" });
  render(<FigureDialogs />);
};
const field = (name: string) => document.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement;

describe("Axis popup: the plot's own frame", () => {
  it("ticking Frame with a colour and a width writes it in one undo step; unticking takes it away", () => {
    open();
    expect(screen.getByRole("checkbox", { name: "Plot frame" })).not.toBeChecked();
    expect(field("Frame color")).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Plot frame" }));
    fireEvent.change(field("Frame color"), { target: { value: "#1F3A93" } });
    fireEvent.change(field("Frame width"), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().plotFrame).toEqual({ color: "#1f3a93", width: 2.5 });
    expect(useApp.getState().history).toHaveLength(1);
    cleanup();
    open(); // it reads back, marked as set on this plot
    expect(screen.getByRole("checkbox", { name: "Plot frame" })).toBeChecked();
    expect(field("Frame color")).toHaveValue("#1f3a93");
    fireEvent.click(screen.getByRole("checkbox", { name: "Plot frame" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().plotFrame).toBeUndefined();
  });

  it("a colour that is not #rrggbb or a width past 12 points keeps Apply from writing it", () => {
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Plot frame" }));
    fireEvent.change(field("Frame color"), { target: { value: "blue" } });
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    fireEvent.change(field("Frame color"), { target: { value: "" } });
    fireEvent.change(field("Frame width"), { target: { value: "13" } });
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    expect(useApp.getState().plotFrame).toBeUndefined();
  });

  it.each([
    ["statistics", { statMode: true }],
    ["a stack", { stackMode: true }],
    ["small multiples", { facetKey: 1 }],
    ["a polar plot", { polarMode: true }],
  ])("has no Frame rows on %s, which the stage cannot frame", (_name, patch) => {
    useApp.setState(patch);
    open();
    expect(screen.queryByRole("checkbox", { name: "Plot frame" })).toBeNull();
  });
});

describe("Axis popup: the top X title's colour and angle", () => {
  it("writes them beside the title's font, and reads them back", () => {
    useApp.setState({ xFmt: { mode: "auto", digits: 2, top: { kind: "linear", factor: 2, title: "E" } } });
    open();
    fireEvent.change(field("Top axis title color"), { target: { value: "#AA00AA" } });
    fireEvent.change(field("Top axis title angle"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().axisLabelStyles.top).toEqual({ look: { color: "#aa00aa", rot: 20 } });
    cleanup();
    open();
    expect(field("Top axis title color")).toHaveValue("#aa00aa");
    expect(field("Top axis title angle")).toHaveValue("20");
  });
});
