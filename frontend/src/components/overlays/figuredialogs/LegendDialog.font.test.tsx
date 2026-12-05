// The legend's font through the Legend popup's own controls: size in points, bold, italic, written with Apply as ONE
// undo step into `PlotView.legendFont` (px), which the legend and the export both read.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import type { Dataset } from "../../../lib/types";
import FigureDialogs from "./FigureDialogs";

const ds: Dataset = { id: "d", name: "M(H)", data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["a", "b"], units: ["V", ""], metadata: {} } };
const st = () => useApp.getState();

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [ds], activeId: "d", yKeys: null, xKey: null, seriesLabels: {}, showLegend: true, legendPos: "sw", legendXY: null, legendFrameXY: null, legendFont: undefined, history: [], future: [] });
});
const open = () => { openFigureDialog({ kind: "legend" }); render(<FigureDialogs />); fireEvent.click(screen.getByRole("tab", { name: "Text" })); };

describe("Legend popup: font", () => {
  it("Apply stores the size in px (pt x 4/3), bold and italic, as one undo step", () => {
    open();
    fireEvent.change(screen.getByLabelText("Legend font size (pt)"), { target: { value: "12" } });
    fireEvent.blur(screen.getByLabelText("Legend font size (pt)")); // what clicking Apply does first
    fireEvent.click(screen.getByRole("checkbox", { name: "Legend bold" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Legend italic" }));
    expect(st().legendFont).toBeUndefined(); // a draft until Apply
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().legendFont).toEqual({ size: 16, bold: true, italic: true });
    expect(st().history.filter((h) => /legend/.test(h.label))).toHaveLength(1);
    st().undo();
    expect(st().legendFont).toBeUndefined();
  });

  it("clearing the size and the boxes puts the font away again (absent = the template's)", () => {
    useApp.setState({ legendFont: { size: 16, bold: true } });
    open();
    fireEvent.change(screen.getByLabelText("Legend font size (pt)"), { target: { value: "" } });
    fireEvent.blur(screen.getByLabelText("Legend font size (pt)"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Legend bold" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().legendFont).toBeUndefined();
  });

  it("an unchanged font records nothing", () => {
    open();
    const before = st().history.length;
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().legendFont).toBeUndefined();
    expect(st().history.some((h) => /font/.test(h.label))).toBe(false);
    expect(st().history.length).toBeGreaterThanOrEqual(before);
  });
});
