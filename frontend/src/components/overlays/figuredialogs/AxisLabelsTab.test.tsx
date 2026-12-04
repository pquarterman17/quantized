// Plan item 54: the axis popup's Labels tab and its colour fields, through the real popup: tick labels (show, colour,
// font, bold, angle on Y too), special ticks, the swatch + text + "theme" colour field.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

vi.mock("../../../lib/api/figureRenderInfo", () => ({
  fetchFigureFonts: () => Promise.resolve({ families: ["DejaVu Serif", "Noto Sans"], aliases: {} }),
}));

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["A"], units: [""], metadata: {} } };

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
});

const open = (axis: "x" | "y" | "y2" = "x", tab = "Labels") => {
  openFigureDialog({ kind: "axis", axis });
  render(<FigureDialogs />);
  if (tab) fireEvent.click(screen.getByRole("tab", { name: tab }));
};
const type = (name: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

describe("Axis popup: Labels", () => {
  it("writes the tick label look and a turned Y into the view, and reads them back", async () => {
    open("y");
    fireEvent.click(screen.getByRole("checkbox", { name: "Y axis Show tick labels" }));
    type("Y axis Tick label color", "#CC0000");
    fireEvent.click(screen.getByRole("checkbox", { name: "Y axis Tick label bold" }));
    type("Y axis Tick label angle (°)", "45");
    type("Y axis Tick label size (pt)", "11");
    await waitFor(() => expect(screen.getByRole("option", { name: "DejaVu Serif" })).toBeTruthy());
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis Tick label font" }), { target: { value: "DejaVu Serif" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const y = useApp.getState().yFmt;
    expect(y.rotate).toBe(45);
    expect(y.size).toBe(11);
    expect(y.lines).toEqual({ labels: { show: false, color: "#cc0000", family: "DejaVu Serif", bold: true } });
    expect(useApp.getState().history.length).toBe(1);
    cleanup();
    useFigureDialog.setState({ open: null });
    open("y");
    expect(screen.getByRole("checkbox", { name: "Y axis Show tick labels" })).toHaveProperty("checked", false);
    expect(screen.getByRole("textbox", { name: "Y axis Tick label color" })).toHaveProperty("value", "#cc0000");
  });

  it("the Scale tab's Rotation field is offered on Y as well", () => {
    open("y", "");
    type("Y axis Rotation (°)", "30");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yFmt.rotate).toBe(30);
  });

  it("gives each typed tick a colour, a length and a grid line of its own, and drops a look when its position goes", () => {
    open("x", "");
    type("X axis Tick positions", "0, 1, 2");
    fireEvent.click(screen.getByRole("tab", { name: "Labels" }));
    type("X axis tick 1 color", "#00AA00");
    type("X axis tick 1 length (pt)", "9");
    fireEvent.click(screen.getByRole("checkbox", { name: "X axis tick 1 grid line" }));
    type("X axis tick 1 grid color", "#0000ff");
    type("X axis tick 1 grid width (pt)", "2");
    type("X axis tick 2 color", "#ff0000");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const lines = useApp.getState().xFmt.lines;
    expect(lines?.special).toEqual([
      { at: 1, color: "#00aa00", length: 9, grid: { color: "#0000ff", width: 2 } },
      { at: 2, color: "#ff0000" },
    ]);
    // Take position 2 out of the typed list: its look goes with it.
    fireEvent.click(screen.getByRole("tab", { name: "Scale & text" }));
    type("X axis Tick positions", "0, 1");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt.lines?.special).toEqual([{ at: 1, color: "#00aa00", length: 9, grid: { color: "#0000ff", width: 2 } }]);
  });

  it("refuses an invalid special tick length", () => {
    open("x", "");
    type("X axis Tick positions", "0, 1");
    fireEvent.click(screen.getByRole("tab", { name: "Labels" }));
    type("X axis tick 1 length (pt)", "99");
    expect(screen.getByRole("alert").textContent).toMatch(/Tick 1 length must be from 0 to 24 pt/);
  });

  it("a colour field is a swatch beside the text, with theme as the empty choice", () => {
    open("x", "Line & ticks");
    const swatch = screen.getByLabelText("X axis Line color swatch");
    expect(swatch).toHaveProperty("type", "color");
    fireEvent.change(swatch, { target: { value: "#12ab34" } });
    expect(screen.getByRole("textbox", { name: "X axis Line color" })).toHaveProperty("value", "#12ab34");
    fireEvent.click(screen.getByRole("button", { name: "X axis Line color: theme" }));
    expect(screen.getByRole("textbox", { name: "X axis Line color" })).toHaveProperty("value", "");
    expect(screen.getByRole("button", { name: "X axis Line color: theme" }).matches(":disabled")).toBe(true);
    // the older Scale-tab field is the same component
    fireEvent.click(screen.getByRole("tab", { name: "Scale & text" }));
    fireEvent.change(screen.getByRole("combobox", { name: "X axis Grid lines" }), { target: { value: "major" } });
    expect(screen.getByLabelText("X axis Grid color swatch")).toHaveProperty("type", "color");
  });
});
