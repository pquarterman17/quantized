// Colour, size, font and underline for the selected part of an axis title, through the real popup (plan item P47): the plain
// title key never holds a tag (release v0.46.0 would print it), the tagged source rides beside it, one undo step.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { defaultPlotView } from "../../../lib/plotview";
import { axisTitleWire } from "../../../lib/exportAxisTitles";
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
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot", xAxisLabel: "Field (T)" });
});

const open = (axis: "x" | "y" = "x") => {
  openFigureDialog({ kind: "axis", axis });
  render(<FigureDialogs />);
};
const field = () => screen.getByRole("textbox", { name: "X axis title" }) as HTMLInputElement;
const select = (a: number, b: number) => {
  field().focus();
  field().setSelectionRange(a, b);
};
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

describe("Axis popup: spans in a title", () => {
  it("underlines the selected part: the plain title is unchanged, the tagged source rides beside it, one undo step", () => {
    open();
    select(0, 5);
    fireEvent.click(screen.getByRole("button", { name: "X axis title underline selected text" }));
    expect(field().value).toBe("<u>Field</u> (T)");
    apply();
    const s = useApp.getState();
    expect(s.xAxisLabel).toBe("Field (T)"); // no tag in the plain key
    expect(s.axisLabelStyles.x?.look?.rich).toBe("<u>Field</u> (T)");
    expect(s.history).toHaveLength(1);
    cleanup();
    open();
    expect(field().value).toBe("<u>Field</u> (T)"); // read back
  });

  it("colours and sizes a part, and the export request carries the source beside the plain label", () => {
    open();
    select(7, 8);
    fireEvent.change(screen.getByLabelText("X axis title selected text color"), { target: { value: "#cc0000" } });
    expect(field().value).toBe("Field (<color=#cc0000>T</color>)");
    select(0, 5);
    fireEvent.change(screen.getByRole("combobox", { name: "X axis title selected text size" }), { target: { value: "18" } });
    expect(field().value).toBe("<size=18>Field</size> (<color=#cc0000>T</color>)");
    apply();
    const s = useApp.getState();
    expect(s.xAxisLabel).toBe("Field (T)");
    expect(axisTitleWire(s).axis_label_styles?.x?.rich).toBe("<size=18>Field</size> (<color=#cc0000>T</color>)");
  });

  it("wraps once for one visit to the colour picker, whatever shades the pointer passes", () => {
    open();
    select(7, 8);
    const swatch = screen.getByLabelText<HTMLInputElement>("X axis title selected text color");
    for (const value of ["#ff0000", "#ee0000", "#cc0000"]) fireEvent.input(swatch, { target: { value } });
    expect(field().value).toBe("Field (T)");
    fireEvent.change(swatch, { target: { value: "#cc0001" } });
    expect(field().value).toBe("Field (<color=#cc0001>T</color>)");
    expect(swatch.value).toBe("#808080"); // the same colour can be picked again
  });

  it("a font is offered from the export's list", async () => {
    open();
    await waitFor(() => expect(screen.getAllByRole("option", { name: "DejaVu Serif" }).length).toBe(2)); // the title's font and the span bar's
    select(0, 5);
    fireEvent.change(screen.getByRole("combobox", { name: "X axis title selected text font" }), { target: { value: "DejaVu Serif" } });
    expect(field().value).toBe("<font=DejaVu Serif>Field</font> (T)");
  });

  it("takes the tags out of the title when the text is cleared back to plain, and drops a source the plain text has left", () => {
    useApp.setState({ xAxisLabel: "Field (T)", axisLabelStyles: { x: { look: { rich: "<u>Field</u> (T)" } } } });
    open();
    fireEvent.change(field(), { target: { value: "Field (T)" } });
    apply();
    expect(useApp.getState().axisLabelStyles.x).toBeUndefined();
    // the Titles card / quick fields edit the plain text: a source for the OLD text is dropped, never drawn
    useApp.setState({ xAxisLabel: "Field (T)", axisLabelStyles: { x: { look: { rich: "<u>Field</u> (T)" } } } });
    setAxisTitleText("x", "Temperature");
    expect(useApp.getState().axisLabelStyles.x).toBeUndefined();
  });

  it("a source for a different text is not sent (stale), and a hidden title sends none", () => {
    const st = { ...defaultPlotView(), axisLabelStyles: { x: { look: { rich: "<u>Field</u> (T)" } } } };
    expect(axisTitleWire({ ...st, xAxisLabel: "Other" }).axis_label_styles?.x?.rich).toBeUndefined();
    expect(axisTitleWire({ ...st, xAxisLabel: " " }).axis_label_styles?.x?.rich).toBeUndefined();
    expect(axisTitleWire({ ...st, xAxisLabel: "Field (T)" }).axis_label_styles?.x?.rich).toBe("<u>Field</u> (T)");
  });

  it("is greyed out with the reason on a plot that cannot draw it", () => {
    useApp.setState({ statMode: true });
    open();
    expect(screen.getByRole("button", { name: "X axis title underline selected text" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "X axis title underline selected text" })).toHaveAttribute("title", expect.stringMatching(/statistics plot/));
  });

  it("an unclosed tag is plain text: nothing is stored as a source", () => {
    open();
    fireEvent.change(field(), { target: { value: "Field <u>(T)" } });
    apply();
    expect(useApp.getState().xAxisLabel).toBe("Field <u>(T)");
    expect(useApp.getState().axisLabelStyles.x?.look?.rich).toBeUndefined();
  });
});
