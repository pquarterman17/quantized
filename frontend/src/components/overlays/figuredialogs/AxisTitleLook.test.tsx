// The axis popup's title look, through the real popup: Show title (and the old single-space mark beside it), font, bold,
// italic, colour and angle of X / Y / Y2, the top axis title's font, one undo step, the lone-space rule, and a field greyed
// out WITH its reason where the plot cannot draw it.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { axisDraft, axisDraftErrors, axisPatch } from "../../../lib/axisDialogModel";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { setAxisTitleText } from "../../../store/axisTitleText";
import { useApp } from "../../../store/useApp";

vi.mock("../../../lib/api/figureRenderInfo", () => ({
  fetchFigureFonts: () => Promise.resolve({ families: ["DejaVu Serif", "Noto Sans"], aliases: {} }),
}));

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [0, 1, 2], values: [[1, 2], [2, 3], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} } };

beforeEach(() => {
  cleanup();
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
});

const open = (axis: "x" | "y" | "y2" = "x") => {
  openFigureDialog({ kind: "axis", axis });
  render(<FigureDialogs />);
};
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

describe("Axis popup: title look", () => {
  it("Show title off writes the switch AND the old mark, in one undo step; on again clears both", () => {
    useApp.setState({ xAxisLabel: "Field (T)" });
    open("x");
    fireEvent.click(screen.getByRole("checkbox", { name: "X axis title Show title" }));
    apply();
    expect(useApp.getState().xAxisLabel).toBe(" "); // release v0.46.0 hides a title by this mark
    expect(useApp.getState().axisLabelStyles.x).toEqual({ look: { hide: true } });
    expect(useApp.getState().history).toHaveLength(1);
    cleanup();
    open("x");
    expect(screen.getByRole("checkbox", { name: "X axis title Show title" })).toHaveProperty("checked", false);
    fireEvent.click(screen.getByRole("checkbox", { name: "X axis title Show title" }));
    apply();
    expect(useApp.getState().xAxisLabel).toBe("");
    expect(useApp.getState().axisLabelStyles.x).toBeUndefined();
  });

  it("a title that is only the old mark (a file from before the switch) reads as not shown", () => {
    useApp.setState({ yAxisLabel: " " });
    open("y");
    expect(screen.getByRole("checkbox", { name: "Y axis title Show title" })).toHaveProperty("checked", false);
    expect(screen.getByRole("textbox", { name: "Y axis title" })).toHaveValue("");
  });

  it("a lone space typed as the title is the same as unticking Show title", () => {
    useApp.setState({ xAxisLabel: "Field (T)" });
    open("x");
    fireEvent.change(screen.getByRole("textbox", { name: "X axis title" }), { target: { value: " " } });
    apply();
    expect(useApp.getState().xAxisLabel).toBe(" ");
    expect(useApp.getState().axisLabelStyles.x?.look?.hide).toBe(true);
  });

  it("writes colour, angle, bold and italic into the title's look, and reads them back", async () => {
    open("y");
    await waitFor(() => expect(screen.getAllByRole("option", { name: "DejaVu Serif" }).length).toBe(2)); // the title's font and the span bar's
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis title font" }), { target: { value: "DejaVu Serif" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Y axis title color" }), { target: { value: "#CC0000" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Y axis title angle" }), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Y axis title Bold" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Y axis title Italic" }));
    apply();
    expect(useApp.getState().axisLabelStyles.y).toEqual({ bold: true, italic: true, look: { family: "DejaVu Serif", color: "#cc0000", rot: 0 } });
    expect(useApp.getState().history).toHaveLength(1);
    cleanup();
    open("y");
    expect(screen.getByRole("textbox", { name: "Y axis title angle" })).toHaveValue("0");
    expect(screen.getByRole("textbox", { name: "Y axis title color" })).toHaveValue("#cc0000");
  });

  it("an angle equal to the axis' own is no key; an angle past 360 is refused", () => {
    const view = defaultPlotView();
    const patch = axisPatch(view, "y", { ...axisDraft(view, "y"), titleRotate: "90" });
    expect(patch.axisLabelStyles?.y).toBeUndefined();
    expect(axisDraftErrors({ ...axisDraft(view, "y"), titleRotate: "400" }, "y").join(" ")).toMatch(/between -360 and 360/);
    expect(axisDraftErrors({ ...axisDraft(view, "y"), titleColor: "red" }, "y").join(" ")).toMatch(/#rrggbb/);
  });

  it("keeps a size set earlier and a look key the popup does not edit", () => {
    const view = { ...defaultPlotView(), axisLabelStyles: { x: { size: 18, look: { dx: 4 } as never } } };
    const patch = axisPatch(view, "x", { ...axisDraft(view, "x"), titleItalic: true });
    expect(patch.axisLabelStyles?.x).toEqual({ size: 18, italic: true, look: { dx: 4 } });
  });

  it("the top axis title takes its font here; the style entry is `top`", () => {
    useApp.setState({ xFmt: { mode: "auto", digits: 2, top: { kind: "linear", factor: 2, title: "2x" } } });
    open("x");
    fireEvent.click(screen.getByRole("checkbox", { name: "Top axis title bold" }));
    apply();
    expect(useApp.getState().axisLabelStyles.top).toEqual({ bold: true });
  });

  it("greys the look out with the reason on a statistics plot and a polar statistics plot; bold stays on a statistics plot; small multiples and stacks take the whole look", () => {
    useApp.setState({ statMode: true });
    open("x");
    expect(screen.getByRole("checkbox", { name: "X axis title Show title" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "X axis title Show title" })).toHaveAttribute("title", expect.stringMatching(/statistics plot/));
    expect(screen.getByRole("checkbox", { name: "X axis title Bold" })).toBeEnabled();
    cleanup();
    useApp.setState({ polarMode: true });
    open("x");
    expect(screen.getByRole("checkbox", { name: "X axis title Bold" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "X axis title Bold" })).toHaveAttribute("title", "not on a polar plot.");
    cleanup();
    cleanup();
    useApp.setState({ statMode: false, polarMode: false, facetKey: 1 });
    open("x");
    expect(screen.getByRole("textbox", { name: "X axis title angle" })).toBeEnabled();
    cleanup();
    useApp.setState({ facetKey: null, stackMode: true });
    open("x");
    expect(screen.getByRole("checkbox", { name: "X axis title Show title" })).toBeEnabled();
  });
});

describe("typed title text keeps the switch in step", () => {
  it("typing a title over a hidden one shows it again, in one undo step; a lone space hides it", () => {
    useApp.setState({ xAxisLabel: " ", axisLabelStyles: { x: { look: { hide: true } } } });
    setAxisTitleText("x", "Field (T)");
    expect(useApp.getState().xAxisLabel).toBe("Field (T)");
    expect(useApp.getState().axisLabelStyles.x).toBeUndefined();
    expect(useApp.getState().history).toHaveLength(1);
    setAxisTitleText("x", " ");
    expect(useApp.getState().axisLabelStyles.x).toEqual({ look: { hide: true } });
    useApp.getState().undo();
    expect(useApp.getState().xAxisLabel).toBe("Field (T)");
  });
});
