// The second legend through the real legend, popup and store: "Move to a new legend" (one undo step), the box's own popup, Delete, the
// refusals (a statistics plot), a plot with one legend, and the rows following their curve. The export half is pinned by
// `lib/legendMoreFixture.test.tsx`; the damaged-entry and column-removal rules by `lib/moreLegends.test.ts`.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "../overlays/figuredialogs/FigureDialogs";
import type { Dataset } from "../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import PlotLegend from "./PlotLegend";

const ds: Dataset = {
  id: "d", name: "M(H)",
  data: { time: [0, 1], values: [[1, 2, 3], [3, 4, 5]], labels: ["a", "b", "c"], units: ["", "", ""], metadata: {} },
};
const st = () => useApp.getState();
const series = [{ label: "a", unit: "" }, { label: "b", unit: "" }, { label: "c", unit: "" }];
const legend = () => render(<PlotLegend series={series} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
const rows = (el: Element) => [...el.querySelectorAll(".qzk-legend-label")].map((e) => e.textContent);
const first = (c: HTMLElement) => c.querySelector(".qzk-legend:not(.qzk-more-legend)") as HTMLElement;
const boxes = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>(".qzk-more-legend")];

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({
    datasets: [ds], activeId: "d", yKeys: null, xKey: null, seriesLabels: {}, seriesOrder: null, hiddenChannels: [], showLegend: true,
    legendPos: "ne", legendXY: null, legendFrameXY: null, legendTitle: null, legendLook: undefined, moreLegends: undefined,
    legendFont: undefined, plotTool: "pointer", history: [], future: [], statMode: false, polarMode: false, facetKey: null, stackMode: false,
  } as never);
});
afterEach(cleanup);

async function moveRowToNewLegend(container: HTMLElement, row: number) {
  fireEvent.contextMenu(container.querySelectorAll(".qzk-legend .it")[row] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Move to a new legend" }));
}

describe("a second legend", () => {
  it("'Move to a new legend' takes the row out of the first, in ONE undo step, and opens that box's popup", async () => {
    const { container } = legend();
    await moveRowToNewLegend(container, 1);
    expect(st().moreLegends).toEqual([{ id: "legend1", at: [0.04, 0.04], rows: [1] }]);
    expect(st().legendLook).toEqual({ hide: [1] });
    expect(st().history).toHaveLength(1);
    expect(useFigureDialog.getState().open).toEqual({ kind: "legend", id: "legend1" });
    await waitFor(() => expect(boxes(container)).toHaveLength(1));
    expect(rows(first(container))).toEqual(["a", "c"]);
    expect(rows(boxes(container)[0]!)).toEqual(["b"]);
    st().undo();
    expect(st().moreLegends).toBeUndefined();
    expect(st().legendLook).toBeUndefined();
  });

  it("the box's own popup sets its title and look and its curves; the popup of the first legend stays the first's", async () => {
    useApp.setState({ moreLegends: [{ id: "legend1", at: [0.1, 0.2], rows: [1] }] });
    const { container } = legend();
    await waitFor(() => expect(boxes(container)).toHaveLength(1));
    fireEvent.doubleClick(boxes(container)[0]!);
    expect(useFigureDialog.getState().open).toEqual({ kind: "legend", id: "legend1" });
    render(<FigureDialogs />);
    expect(screen.queryByRole("checkbox", { name: "Show legend" })).toBeNull(); // the first legend's own switch is not here
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Second" } });
    fireEvent.change(screen.getByLabelText("Frame width (px)"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Show row for c" }));
    fireEvent.click(screen.getByRole("button", { name: "Move c up" })); // the list reads b, a, c: two steps put c first
    fireEvent.click(screen.getByRole("button", { name: "Move c up" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().moreLegends).toEqual([{ id: "legend1", at: [0.1, 0.2], title: "Second", look: { frameWidth: 2 }, rows: [2, 1] }]);
    expect(st().history).toHaveLength(1);
    expect(st().legendLook).toBeUndefined(); // the first legend is untouched
    await waitFor(() => expect(rows(boxes(container)[0]!)).toEqual(["c", "b"]));
  });

  it("a curve can be in both legends, in one or in none", async () => {
    useApp.setState({ legendLook: { hide: [2] }, moreLegends: [{ id: "legend1", at: [0.1, 0.2], rows: [0] }] });
    const { container } = legend();
    await waitFor(() => expect(boxes(container)).toHaveLength(1));
    expect(rows(first(container))).toEqual(["a", "b"]); // a is in both, b only in the first, c in neither
    expect(rows(boxes(container)[0]!)).toEqual(["a"]);
  });

  it("Delete removes the focused box, and undo brings it back in one step", async () => {
    useApp.setState({ moreLegends: [{ id: "legend1", at: [0.1, 0.2], rows: [1] }] });
    const { container } = legend();
    await waitFor(() => expect(boxes(container)).toHaveLength(1));
    fireEvent.keyDown(boxes(container)[0]!, { key: "Delete" });
    expect(st().moreLegends).toBeUndefined();
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(st().moreLegends).toHaveLength(1);
  });

  it("the box's menu deletes it too", async () => {
    useApp.setState({ moreLegends: [{ id: "legend1", at: [0.1, 0.2], rows: [1] }] });
    const { container } = legend();
    await waitFor(() => expect(boxes(container)).toHaveLength(1));
    fireEvent.contextMenu(boxes(container)[0]!);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete legend" }));
    expect(st().moreLegends).toBeUndefined();
  });

  it("the first legend's popup makes a new legend of its unticked rows, in one step", async () => {
    openFigureDialog({ kind: "legend" });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Show row for a" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show row for c" }));
    fireEvent.click(screen.getByRole("button", { name: "New legend" }));
    expect(st().moreLegends).toEqual([{ id: "legend1", at: [0.04, 0.04], rows: [0, 2] }]);
    expect(st().legendLook).toEqual({ hide: [0, 2] });
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(st().moreLegends).toBeUndefined();
    expect(st().legendLook).toBeUndefined();
  });

  it("a plot with one legend draws one box and its menu offers the move", async () => {
    const { container } = legend();
    expect(boxes(container)).toHaveLength(0);
    fireEvent.contextMenu(container.querySelectorAll(".qzk-legend .it")[0] as HTMLElement);
    expect(await screen.findByRole("menuitem", { name: "Move to a new legend" })).toBeEnabled();
  });

  it("is refused with a reason where the legend is the statistics painters' (menu, popup button)", async () => {
    useApp.setState({ statMode: true });
    const { container } = legend();
    fireEvent.contextMenu(container.querySelectorAll(".qzk-legend .it")[0] as HTMLElement);
    const item = await screen.findByRole("menuitem", { name: "Move to a new legend" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(item).toHaveAttribute("title", "A statistics plot's legend keeps its own layout.");
    cleanup();
    openFigureDialog({ kind: "legend" });
    render(<FigureDialogs />);
    expect(screen.getByRole("button", { name: "New legend" })).toBeDisabled();
  });

  it("a box with its curves hidden or gone draws nothing, and a new curve is in no box", async () => {
    useApp.setState({ moreLegends: [{ id: "legend1", at: [0.1, 0.2], rows: [2] }] });
    const { container, rerender } = legend();
    await waitFor(() => expect(boxes(container)).toHaveLength(1));
    rerender(<PlotLegend series={series} plotted={[0, 1, 2]} hidden={[false, false, true]} />);
    expect(boxes(container)).toHaveLength(0); // the curve is hidden: no box, as in the export
    rerender(<PlotLegend series={series.slice(0, 2)} plotted={[0, 1]} hidden={[false, false]} />);
    expect(boxes(container)).toHaveLength(0); // the curve is not plotted
  });
});
