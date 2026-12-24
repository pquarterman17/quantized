// Plan item 54: the axis popup's "Line & ticks" tab, through the real popup: type, Apply, read the view, reopen,
// undo (one step), and the reasons a field is disabled.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { pickIcon } from "../../../test/iconSelect";

import FigureDialogs from "./FigureDialogs";
import { hiddenFrameSides } from "../../../lib/axisFrameSides";
import { linesDraft } from "../../../lib/axisLinesModel";
import { figureDivides, originDividePatch } from "../../../lib/originTickDivide";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset, OriginFigure } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["A"], units: [""], metadata: {} } };

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
});

const open = (axis: "x" | "y" | "y2" = "x") => {
  openFigureDialog({ kind: "axis", axis });
  render(<FigureDialogs />);
  fireEvent.click(screen.getByRole("tab", { name: "Line & ticks" }));
};
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

describe("Axis popup: Line & ticks", () => {
  it("writes the line, tick look and opposite side into the view in one undo step, and reads them back", () => {
    open("x");
    type("X axis Line width (pt)", "2");
    type("X axis Line color", "#CC0000");
    fireEvent.change(screen.getByRole("combobox", { name: "X axis Major direction" }), { target: { value: "both" } });
    type("X axis Major length (pt)", "8");
    fireEvent.change(screen.getByRole("combobox", { name: "X axis Minor direction" }), { target: { value: "none" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "X axis Opposite ticks" }));
    type("X axis Grid width (pt)", "1.5");
    type("X axis Minor grid color", "#996633");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const x = useApp.getState().xFmt;
    expect(x.ticks).toBe("both");
    expect(x.lines).toEqual({ line: { width: 2, color: "#cc0000" }, major: { length: 8 }, minor: { dir: "none" }, opposite: { ticks: true } });
    expect(useApp.getState().history.length).toBe(1);
    // A grid look only exists with a grid: the popup's grid switch is on the Scale tab.
    expect(x.grid).toBeUndefined();
    cleanup();
    useFigureDialog.setState({ open: null });
    // Reopened, every field reads back.
    open("x");
    expect(screen.getByLabelText("X axis Line width (pt)")).toHaveProperty("value", "2");
    expect(screen.getByRole("combobox", { name: "X axis Major direction" })).toHaveProperty("value", "both");
    expect(screen.getByRole("checkbox", { name: "X axis Opposite ticks" })).toHaveProperty("checked", true);
  });

  it("the grid's newer keys ride the axis grid, and an untouched popup writes nothing", () => {
    useApp.setState({ xFmt: { mode: "auto", digits: 2, grid: { major: true, minor: true } } });
    open("x");
    type("X axis Grid width (pt)", "1.5");
    pickIcon("X axis Minor grid dash", "dashdot");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt.grid).toEqual({ major: true, minor: true, width: 1.5, minorDash: "dashdot" });
    // Apply again with nothing edited: no history entry, no rebuilt format.
    const n = useApp.getState().history.length;
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().history.length).toBe(n);
  });

  it("refuses a value the export and the canvas could not draw", () => {
    open("y");
    type("Y axis Major length (pt)", "99");
    expect(screen.getByRole("alert").textContent).toMatch(/Major tick length must be from 0 to 24 pt/);
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().yFmt.lines).toBeUndefined();
  });

  it("disables the opposite side with the reason where that side is taken", () => {
    useApp.setState({ y2Keys: [1] });
    open("y");
    expect(screen.getByRole("checkbox", { name: "Y axis Opposite ticks" })).toHaveProperty("disabled", true);
    expect(screen.getByText("The right side is taken by a Y2 axis.")).toBeTruthy();
  });

  it("disables everything on small multiples with its reason", () => {
    useApp.setState({ facetKey: 1 });
    open("x");
    expect(screen.getByText(/not on small-multiples panels yet/)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "X axis Opposite labels" }).matches(":disabled")).toBe(true);
  });

  it("disables everything on a statistics plot with its reason", () => {
    useApp.setState({ statMode: true });
    open("x");
    expect(screen.getByText(/not on a statistics plot yet/)).toBeTruthy();
    expect(screen.getByLabelText("X axis Line width (pt)").matches(":disabled")).toBe(true);
  });
  it("takes a tick length picked from the list, through the real popup, and writes it like a typed one", () => {
    open("x");
    fireEvent.click(screen.getByRole("button", { name: "X axis Major length (pt), common values" }));
    fireEvent.click(screen.getByRole("option", { name: "6" }));
    expect(screen.getByLabelText("X axis Major length (pt)")).toHaveProperty("value", "6");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt.lines).toEqual({ major: { length: 6 } });
    expect(useApp.getState().history.length).toBe(1);
  });

  // An imported Origin graph whose box has open sides (F-1527), with the axis box on as it is by default.
  const imported = (sides: OriginFigure["axis_sides"], upper?: OriginFigure["axis_sides"]) => {
    const fig = (axis_sides: OriginFigure["axis_sides"]) => ({ axis_sides }) as OriginFigure;
    const s = useApp.getState();
    useApp.setState({ ...originDividePatch(s, figureDivides(fig(sides), upper && fig(upper))), ...(upper ? { y2Keys: [1] } : {}) });
  };
  const openSides = () => {
    const s = useApp.getState();
    return [...hiddenFrameSides(s.xFmt, s.yFmt, s.y2Keys?.length ? s.y2Fmt : undefined)].sort();
  };
  const reopen = (axis: "x" | "y" | "y2") => {
    cleanup();
    useFigureDialog.setState({ open: null });
    open(axis);
  };
  const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

  it("keeps the sides Origin leaves open when something else of the axis is edited", () => {
    imported(["bottom", "left"]);
    expect(openSides()).toEqual(["right", "top"]);
    for (const [axis, name] of [["x", "X axis"], ["y", "Y axis"]] as const) {
      reopen(axis);
      type(`${name} Major length (pt)`, "8");
      apply();
    }
    expect(useApp.getState().xFmt.lines).toEqual({ major: { length: 8 }, opposite: { line: false, ticks: false } });
    expect(openSides()).toEqual(["right", "top"]);
  });

  it("shows an open side again when its box is ticked, and says it is hidden until then", () => {
    imported(["bottom", "left"]);
    open("x");
    const line = screen.getByRole("checkbox", { name: "X axis Opposite line" });
    expect(line).toHaveProperty("checked", false);
    expect(line).toHaveProperty("title", "This side is hidden. Tick to show it");
    fireEvent.click(line);
    apply();
    expect(useApp.getState().xFmt.lines?.opposite?.line).toBe(true);
    expect(openSides()).toEqual(["right"]);
  });

  it("shows a hidden near side again with the axis box on, for X, Y and Y2", () => {
    imported([], []);
    expect(useApp.getState().showAxisBox).toBe(true);
    expect(openSides()).toEqual(["bottom", "left", "right", "top"]);
    for (const [axis, name] of [["x", "X axis"], ["y", "Y axis"], ["y2", "Y2 (right) axis"]] as const) {
      reopen(axis);
      const line = screen.getByRole("combobox", { name: `${name} Axis line` });
      expect(line).toHaveProperty("value", "hide");
      expect(line).toHaveProperty("disabled", false);
      fireEvent.change(line, { target: { value: "show" } });
      expect(line).toHaveProperty("value", "show");
      expect(line).toHaveProperty("disabled", false); // still free to go back before Apply
      apply();
    }
    expect(openSides()).toEqual(["top"]);
    expect(useApp.getState().xFmt.lines?.line).toBeUndefined(); // the box draws it, as on any other plot
  });

  it("an ordinary axis stores what it stored, and its box line stays the box's", () => {
    open("x");
    const line = screen.getByRole("combobox", { name: "X axis Axis line" });
    expect([line.matches(":disabled"), (line as HTMLSelectElement).value]).toEqual([true, "show"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "X axis Opposite line" }));
    apply();
    expect(useApp.getState().xFmt).toEqual({ mode: "auto", digits: 2, lines: { opposite: { line: true } } });
    fireEvent.click(screen.getByRole("checkbox", { name: "X axis Opposite line" }));
    apply();
    expect(useApp.getState().xFmt).toEqual({ mode: "auto", digits: 2 });
    expect(linesDraft({ mode: "auto", digits: 2, lines: { line: { show: true }, opposite: { ticks: true } } })).not.toHaveProperty("linesOff");
  });
});
