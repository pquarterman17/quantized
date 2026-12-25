// GUI redesign 5.3 (2): the Format panel's controls act on the plot as they
// are used, and one completed edit is one undo step, whatever the control
// writes per keystroke or per pixel. No mode mock: this is the shipped default.

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView } from "../../lib/plotview";
import type { DataStruct } from "../../lib/types";
import { useFigureDialog, type FigureDialog } from "../../store/figureDialogs";
import { useInspectorCards } from "../../store/inspectorCards";
import { usePlotSelection, type PlotSelection } from "../../store/plotSelection";
import { useApp } from "../../store/useApp";
import Inspector from "./Inspector";

const data: DataStruct = {
  time: [1, 2, 3], values: [[10, 1], [20, 2], [30, 3]], labels: ["Moment", "Field"], units: ["emu", "Oe"], metadata: {},
};
const st = () => useApp.getState();
const steps = () => st().history.map((e) => e.label);

beforeEach(() => {
  useInspectorCards.setState({ open: {} });
  usePlotSelection.setState({ sel: null, onCanvas: true });
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...defaultPlotView(), datasets: [{ id: "d1", name: "sample", data }], activeId: "d1", folders: [], stageTab: "plot",
    yKeys: [0, 1], y2Keys: [], yAxes: [], showLegend: true, selectedAnnotationId: null, selectedShapeId: null,
    annotations: [{ id: "a1", x: 1, y: 1, text: "peak" }] as never,
    shapes: [{ id: "s1", kind: "line", x1: 0, y1: 0, x2: 1, y2: 1 }] as never,
    history: [], future: [], viewHistory: [], viewFuture: [],
  });
});

function open(sel: PlotSelection) {
  render(<Inspector />);
  act(() => usePlotSelection.setState({ sel }));
}
const row = (ch: number) => within(document.getElementById(`series-style-${ch}`) as HTMLElement);

describe("Format panel: live, one undo step per completed edit", () => {
  it("a typed width draws as it is typed and is ONE step, undone to the value before", async () => {
    const user = userEvent.setup();
    act(() => st().setSeriesStyle(1, { width: 3 }));
    open({ kind: "series", channel: 1 });
    const width = row(1).getByLabelText("Line width");
    await user.clear(width);
    await user.type(width, "2.5");
    expect(st().seriesStyles[1].width).toBe(2.5); // no Apply, no blur
    expect(steps()).toHaveLength(2);
    act(() => st().undo());
    expect(st().seriesStyles[1].width).toBe(3);
  });

  it("leaving the field, or Enter, completes the edit: the next one is its own step", async () => {
    const user = userEvent.setup();
    open({ kind: "series", channel: 1 });
    const width = row(1).getByLabelText("Line width");
    await user.type(width, "12{Enter}");
    await user.type(width, "3");
    expect(st().seriesStyles[1].width).toBe(123);
    expect(steps()).toHaveLength(2);
    await user.tab();
    await user.clear(width);
    await user.type(width, "14");
    expect(steps()).toHaveLength(3);
    act(() => st().undo());
    expect(st().seriesStyles[1].width).toBe(123);
  });

  it("two fields are two steps; a check box is a step of its own", async () => {
    const user = userEvent.setup();
    open({ kind: "series", channel: 0 });
    await user.type(row(0).getByLabelText("Line width"), "25");
    await user.type(row(0).getByLabelText("Line transparency"), "50");
    await user.click(row(0).getByRole("checkbox", { name: "Markers" }));
    await user.click(row(0).getByRole("checkbox", { name: "Markers" }));
    expect(steps()).toHaveLength(4);
  });

  it("a colour drag is one step; a second press starts another", () => {
    open({ kind: "series", channel: 0 });
    const color = row(0).getByTitle("Custom color");
    const drag = (hexes: string[]) => {
      fireEvent.pointerDown(color);
      for (const value of hexes) fireEvent.change(color, { target: { value } });
    };
    drag(["#111111", "#222222", "#333333"]);
    expect(st().seriesStyles[0].color).toBe("#333333");
    expect(steps()).toHaveLength(1);
    drag(["#444444", "#555555"]);
    expect(steps()).toHaveLength(2);
    act(() => st().undo());
    expect(st().seriesStyles[0].color).toBe("#333333");
  });

  it("a step pushed by something else during typing is not swallowed", async () => {
    const user = userEvent.setup();
    open({ kind: "series", channel: 0 });
    const width = row(0).getByLabelText("Line width");
    await user.type(width, "2");
    act(() => st().setSeriesLabel(1, "renamed elsewhere"));
    await user.type(width, "5");
    expect(steps()).toEqual(["style curve", "rename curve", "style curve"]);
    act(() => st().undo());
    expect(st().seriesLabels[1]).toBe("renamed elsewhere");
    expect(st().seriesStyles[0].width).toBe(2);
  });

  it("a zoom made between two keystrokes keeps its own step: undoing the edit leaves it", async () => {
    const user = userEvent.setup();
    open({ kind: "series", channel: 0 });
    const width = row(0).getByLabelText("Line width");
    await user.type(width, "2");
    act(() => useApp.setState({ xLim: [1, 2] }));
    await user.type(width, "5");
    act(() => st().undo());
    expect(st().seriesStyles[0]?.width).toBeUndefined();
    expect(st().xLim).toEqual([1, 2]);
  });

  it("a typed coordinate of a shape is one step", async () => {
    const user = userEvent.setup();
    render(<Inspector />);
    act(() => st().setSelectedShapeId("s1"));
    const field = document.querySelector<HTMLInputElement>('.qzk-inspector details[data-card-id="Shapes"] input.qz-num')!;
    await user.clear(field);
    await user.type(field, "12.75{Enter}");
    expect(st().shapes[0].x1).toBe(12.75);
    expect(steps()).toHaveLength(1);
  });

  it("a selected axis on a probability scale names it, and Log replaces it in one step", async () => {
    useApp.setState({ yFmt: { ...st().yFmt, prob: "probit" } });
    open({ kind: "axis", axis: "y" });
    const scale = screen.getByLabelText("Selected Y axis scale");
    expect(scale).toHaveDisplayValue("Probit");
    await userEvent.setup().selectOptions(scale, "log");
    expect([st().yScale, st().yFmt.prob]).toEqual(["log", undefined]);
    expect(steps()).toHaveLength(1);
  });

  const popups: [string, () => void, string, FigureDialog][] = [
    ["a curve", () => usePlotSelection.setState({ sel: { kind: "series", channel: 1 } }), "Format curve…", { kind: "plotDetails", channel: 1 }],
    ["an axis", () => usePlotSelection.setState({ sel: { kind: "axis", axis: "x" } }), "Format axis…", { kind: "axis", axis: "x" }],
    ["the legend", () => usePlotSelection.setState({ sel: { kind: "legend" } }), "Format legend…", { kind: "legend" }],
    ["a note", () => st().setSelectedAnnotationId("a1"), "Format text…", { kind: "note", id: "a1" }],
    ["a shape", () => st().setSelectedShapeId("s1"), "Format shape…", { kind: "shape", id: "s1" }],
  ];
  it.each(popups)("%s keeps its full popup one button away", (_n, select, label, dialog) => {
    render(<Inspector />);
    act(select);
    fireEvent.click(within(screen.getByRole("region", { name: "Selection" })).getByRole("button", { name: label }));
    expect(useFigureDialog.getState().open).toEqual(dialog);
  });
});
