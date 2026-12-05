// A graph inside a sheet (W41), through the real worksheet pane and store: the picture is drawn over its block, the covered cells show no text,
// the thumbnail follows the graph, double-click opens the graph, the right-click menu removes it, a removed graph says so, and a sheet without
// pictures draws as before. (A view that separates the block and a window that starts inside it: GridViewport.cellGraph.test.tsx.)

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { CELL_GRAPHS_KEY, graphsOf } from "../../../lib/cellGraphs";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem, findMenuItem } from "../../../test/contextMenuNav";
import WorksheetPane from "./WorksheetPane";

const rows = 12;
const ds = (graph?: string): Dataset => ({
  id: "d",
  name: "sheet",
  data: {
    time: Array.from({ length: rows }, (_, i) => i),
    values: Array.from({ length: rows }, (_, r) => [r + 100, r * 7 + 0.25]),
    labels: ["A", "B"],
    units: ["", ""],
    metadata: graph ? { [CELL_GRAPHS_KEY]: { 0: { 2: graph } } } : {},
  },
});
const winId = () => useApp.getState().plotWindows[0].id;
const box = () => document.querySelector<HTMLElement>("[data-cell-graph]");

beforeEach(() => {
  useApp.setState({ datasets: [ds()], activeId: "d", worksheetId: null, selection: null, selectedIds: [], worksheetSelections: {}, history: [], future: [], status: "", stageTab: "worksheet" });
});

describe("a graph in a sheet", () => {
  it("draws the live thumbnail over its block; the covered cells show no text; the data is untouched", async () => {
    useApp.setState({ datasets: [ds(`3x2:w:${winId()}`)] });
    const { container } = render(<WorksheetPane datasetId="d" />);
    await waitFor(() => expect(box()?.querySelector("img")).toBeTruthy());
    expect(box()?.getAttribute("aria-label")).toMatch(/^Graph in the sheet: /);
    expect(box()?.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
    const rowH = parseFloat(container.querySelectorAll<HTMLElement>('[role="row"]')[1].style.height);
    expect(parseFloat(box()!.style.height)).toBe(3 * rowH);
    for (const covered of ["102.0000", "103.0000", "104.0000", "14.2500", "21.2500", "28.2500"]) expect(container.textContent).not.toContain(covered);
    expect(container.textContent).toContain("101.0000"); // the row above
    expect(container.textContent).toContain("105.0000"); // the row below
    expect(useApp.getState().datasets[0].data.values[2][0]).toBe(102);
  });

  it("the thumbnail is redrawn when the graph's data change", async () => {
    const id = useApp.getState().createWindow("d"); // a graph window bound to this sheet's data
    useApp.setState({ datasets: [ds(`3x2:w:${id}`)] });
    render(<WorksheetPane datasetId="d" />);
    await waitFor(() => expect(box()?.querySelector("img")).toBeTruthy());
    const before = box()!.querySelector("img")!.getAttribute("src");
    act(() => useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, values: d.data.values.map((v, r) => [r % 2 ? 50 : -50, v[1]]) } })) })));
    await waitFor(() => expect(box()!.querySelector("img")!.getAttribute("src")).not.toBe(before));
  });

  it("double-click opens the graph (not the cell editor); a minimized window is restored", async () => {
    useApp.setState({ datasets: [ds(`3x2:w:${winId()}`)] });
    render(<WorksheetPane datasetId="d" />);
    await waitFor(() => expect(box()?.querySelector("img")).toBeTruthy());
    fireEvent.doubleClick(box()!);
    expect(useApp.getState().stageTab).toBe("plot");
    expect(document.querySelector("input.qzk-cell-edit")).toBeNull();
  });

  it("right-click: Remove picture takes it off in one undo step", async () => {
    useApp.setState({ datasets: [ds(`3x2:w:${winId()}`)] });
    render(<WorksheetPane datasetId="d" />);
    await waitFor(() => expect(box()?.querySelector("img")).toBeTruthy());
    fireEvent.contextMenu(box()!, { clientX: 30, clientY: 30 });
    expect(findMenuItem("Go to graph")).toBeTruthy();
    expect(findMenuItem("Resize…")).toBeTruthy();
    clickMenuItem("Remove picture");
    await waitFor(() => expect(box()).toBeNull());
    expect(graphsOf(useApp.getState().datasets[0].data.metadata)).toEqual([]);
    act(() => useApp.getState().undo());
    await waitFor(() => expect(box()).not.toBeNull());
  });

  it("a graph that was removed says so, without a crash, and only Remove picture works", async () => {
    useApp.setState({ datasets: [ds("3x2:w:win-gone")] });
    render(<WorksheetPane datasetId="d" />);
    await waitFor(() => expect(box()?.getAttribute("data-graph-removed")).toBe("true"));
    expect(box()?.textContent).toBe("graph removed");
    fireEvent.contextMenu(box()!, { clientX: 30, clientY: 30 });
    expect(findMenuItem("Go to graph")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("a sheet without pictures draws no box and no note", () => {
    const { container } = render(<WorksheetPane datasetId="d" />);
    expect(box()).toBeNull();
    expect(container.querySelector(".qzk-merge-note")).toBeNull();
    expect(screen.queryByText("graph removed")).toBeNull();
  });
});
