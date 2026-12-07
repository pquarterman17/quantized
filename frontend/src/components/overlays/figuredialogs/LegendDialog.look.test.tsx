// The Legend popup's look and rows, through the real popup and the real store: what Apply writes, that one Apply is one undo step, that a
// legend nobody touched saves nothing, and that the rows follow their CURVE (its channel) when curves are added, hidden or reordered.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { loadMarks } from "../../../lib/marksLoader";

import PlotLegend from "../../Stage/PlotLegend";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const ds: Dataset = {
  id: "d", name: "M(H)",
  data: { time: [0, 1], values: [[1, 2, 3], [3, 4, 5]], labels: ["a", "b", "c"], units: ["", "", ""], metadata: {} },
};
const st = () => useApp.getState();

beforeAll(async () => { await loadMarks(); }); // the legend look rides the marks chunk, which a view with a look loads

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({
    datasets: [ds], activeId: "d", yKeys: null, xKey: null, seriesLabels: {}, seriesOrder: null, hiddenChannels: [], showLegend: true,
    legendPos: "sw", legendXY: null, legendFrameXY: null, legendTitle: null, legendLook: undefined, legendFont: undefined,
    history: [], future: [], statMode: false,
  });
});
afterEach(cleanup);

const open = () => {
  openFigureDialog({ kind: "legend" });
  render(<FigureDialogs />);
};
const openRows = () => { open(); fireEvent.click(screen.getByRole("tab", { name: "Rows" })); };
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

describe("Legend popup: the box look", () => {
  it("writes the title and the look in ONE undo step, and undo takes both back", () => {
    open();
    type("Title", "Samples");
    type("Frame width (px)", "2");
    type("Opacity (%)", "50");
    type("Legend columns", "2");
    type("Swatch length", "3");
    type("Row spacing", "1");
    fireEvent.change(screen.getByLabelText("Background, any colour"), { target: { value: "#ffffee" } });
    fireEvent.change(screen.getByLabelText("Frame colour, any colour"), { target: { value: "#cc0000" } });
    apply();
    expect(st().legendTitle).toBe("Samples");
    expect(st().legendLook).toEqual({ frameColor: "#cc0000", frameWidth: 2, bg: "#ffffee", bgOpacity: 0.5, columns: 2, swatch: 3, gap: 1 });
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(st().legendTitle).toBeNull();
    expect(st().legendLook).toBeUndefined();
  });

  it("a legend nobody touched saves no look and records no step", () => {
    open();
    apply();
    expect(st().legendLook).toBeUndefined();
    expect(st().history).toHaveLength(0);
  });

  it("a blank or damaged entry is as if it was never set", () => {
    open();
    type("Frame width (px)", "wide");
    type("Opacity (%)", "500");
    type("Swatch length", "");
    apply();
    expect(st().legendLook).toBeUndefined();
  });

  it("one row", () => {
    open();
    type("Legend columns", "row");
    apply();
    expect(st().legendLook).toEqual({ oneRow: true });
  });

  it("greys the layout fields with a reason on a statistics plot", () => {
    useApp.setState({ statMode: true });
    open();
    expect(screen.getByLabelText("Legend columns")).toBeDisabled();
    expect(screen.getByLabelText("Swatch length")).toBeDisabled();
    expect(screen.getAllByText("A statistics plot's legend keeps its own layout.").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Frame width (px)")).not.toBeDisabled(); // the frame and the background do apply there
  });
});

describe("Legend popup: the rows", () => {
  const rows = (container: HTMLElement) => [...container.querySelectorAll(".qzk-legend-label")].map((e) => e.textContent);
  const legend = () => render(<PlotLegend series={[{ label: "a", unit: "" }, { label: "b", unit: "" }, { label: "c", unit: "" }]} plotted={[0, 1, 2]} hidden={[false, false, false]} />).container;

  it("a ticked-off row leaves the box and keeps its curve", () => {
    openRows();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show row for b" }));
    apply();
    expect(st().legendLook).toEqual({ hide: [1] });
    expect(st().hiddenChannels).toEqual([]); // the curve is not hidden
    cleanup();
    expect(rows(legend())).toEqual(["a", "c"]);
  });

  it("the legend's own order, set by the arrows, is saved by channel and drawn", () => {
    openRows();
    fireEvent.click(screen.getByRole("button", { name: "Move c up" }));
    fireEvent.click(screen.getByRole("button", { name: "Move c up" }));
    apply();
    expect(st().legendLook).toEqual({ order: [2, 0, 1] });
    cleanup();
    expect(rows(legend())).toEqual(["c", "a", "b"]);
  });

  it("the order is the legend's, not the drawing's: the curves keep their own order", () => {
    openRows();
    fireEvent.click(screen.getByRole("button", { name: "Move b up" }));
    apply();
    expect(st().seriesOrder).toBeNull();
  });

  it("Reset to curves puts every row back, listed, in drawing order, with the curve's own text", () => {
    useApp.setState({ legendLook: { hide: [0], order: [2, 1, 0], frameWidth: 2 }, seriesLabels: { 1: "Bee" } });
    openRows();
    fireEvent.click(screen.getByRole("button", { name: "Reset to curves" }));
    apply();
    expect(st().legendLook).toEqual({ frameWidth: 2 }); // the box look stays
    expect(st().seriesLabels).toEqual({});
  });

  it("rows follow their curve when a curve is added, removed or hidden", () => {
    useApp.setState({ legendLook: { hide: [1], order: [2, 0, 1] } });
    const { container, rerender } = render(<PlotLegend series={[{ label: "a", unit: "" }, { label: "b", unit: "" }, { label: "c", unit: "" }]} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
    expect(rows(container)).toEqual(["c", "a"]);
    // channel 0 removed from the plot: c and b are now positions 0 and 1; c still leads and b is still left out
    rerender(<PlotLegend series={[{ label: "b", unit: "" }, { label: "c", unit: "" }]} plotted={[1, 2]} hidden={[false, false]} />);
    expect(rows(container)).toEqual(["c"]);
    // a new curve (channel 3) joins: it is listed after the arranged rows
    rerender(<PlotLegend series={[{ label: "a", unit: "" }, { label: "b", unit: "" }, { label: "c", unit: "" }, { label: "d", unit: "" }]} plotted={[0, 1, 2, 3]} hidden={[false, false, false, false]} />);
    expect(rows(container)).toEqual(["c", "a", "d"]);
    // a curve hidden from the plot is a different thing from a row left out
    rerender(<PlotLegend series={[{ label: "a", unit: "" }, { label: "b", unit: "" }, { label: "c", unit: "" }, { label: "d", unit: "" }]} plotted={[0, 1, 2, 3]} hidden={[true, false, false, false]} />);
    expect(rows(container)).toEqual(["c", "a", "d"]);
  });

  it("greys the row list with a reason on a statistics plot, but not the entry texts", () => {
    useApp.setState({ statMode: true });
    openRows();
    expect(screen.getByRole("button", { name: "Reset to curves" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Show row for a" })).toBeDisabled();
    expect(screen.getByLabelText("Legend entry for a")).not.toBeDisabled(); // a statistics bar chart names its series by these texts (statRenderBar)
  });
});
