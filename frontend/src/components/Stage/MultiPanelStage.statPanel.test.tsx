// F-560: a violin layer on a multi-panel page is hosted by the stage as a statistics panel: no uPlot of its own, the Stat
// stage's drawing (the same `StatStagePlot` a background window uses) in its cell, beside an ordinary XY panel, and the
// page's exports refuse by name rather than draw an empty frame.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { loadMarks } from "../../lib/marksLoader";
import type { SpatialPanel } from "../../lib/multipanel";
import { resolveFigurePanels } from "../../lib/originSpatialPanels";
import { canExportSpatialPage } from "../../lib/spatialPageExport";
import { runExportSpatialPageCommand } from "../../lib/exportPageCommand";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const { created, MockUPlot } = vi.hoisted(() => {
  const created: { data: unknown[][] }[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(_opts: never, data: unknown[][]) {
      created.push({ data });
    }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

const cells = ["a", "a", "a", "b", "b", "b", "b"];
const ds: Dataset = {
  id: "d1", name: "Book1",
  data: {
    time: [1, 2, 3, 4, 5, 6, 7], values: [[0.8, 1], [0.7, 2], [0.9, 3], [0.2, 4], [0.3, 5], [0.4, 6], [0.5, 7]], labels: ["B", "C"], units: ["", ""],
    metadata: {
      origin_book: "Book1", origin_column_names: ["B", "C"], x_column_name: "",
      column_designations: { A: "X", B: "Y", C: "Y" }, origin_text_columns: { A: cells },
    },
  },
};
const fig = (layer: number, over: Partial<OriginFigure>): OriginFigure =>
  ({ name: "G", layer, x_from: 0.5, x_to: 2.5, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 0, annotations: [], curves: [], ...over }) as OriginFigure;
const omitted = (y: string) => [{ book: "Book1", x: "", y, recorded: "Book1", reason: "stat_layer_in_multi_layer_page" }];
const entry = (id: string, figure: OriginFigure) => ({ id, stem: "s", datasetId: "d1", siblingIds: ["d1"], figure });
const family = [
  entry("f1", fig(1, { x_from: 0, x_to: 8, y_to: 8, n_curves: 1, curves: [{ book: "Book1", x: "", y: "C", style: "scatter" }] })),
  entry("f2", fig(2, { stat_layer: { kind: "violin", book: "Book1", ys: ["B"] }, curve_sheet_omitted: omitted("B") })),
];

function panels(): SpatialPanel[] {
  return resolveFigurePanels(family, [ds])!.map((p, col): SpatialPanel => ({
    ...p, row: 0, col,
    frameRect: { left: col / 2, top: 0, width: 0.5, height: 1 }, layoutAspect: 2,
  }));
}

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => vi.unstubAllGlobals());

describe("a violin layer beside an XY panel", () => {
  it("hosts the Stat stage's drawing in its cell and builds a uPlot only for the XY panel", async () => {
    await loadMarks();
    const ps = panels();
    expect(ps[1].stat?.picks.mode).toBe("violin");
    useApp.setState({ datasets: [ds], activeId: "d1", composition: spatialComposition(ps) });
    render(<MultiPanelStage composition={spatialComposition(ps)} />);
    const cell = await screen.findByTestId("stat-panel-cell", {}, { timeout: 5000 });
    // every uPlot built is the scatter's (x + one series): a rebuild repeats it, the violin never makes one
    expect(created.length).toBeGreaterThan(0);
    expect(created.every((c) => c.data.length === 2)).toBe(true);
    expect(created[0].data[0]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // the cell is the violin layer's own panel div, and holds the Stat canvas
    expect(cell.closest(".qzk-spatial-panel")).not.toBeNull();
    await waitFor(() => expect(cell.querySelector("canvas")).not.toBeNull());
    expect(cell.title).toMatch(/full-page Statistics view/);
  });

  it("a double-click opens the XY panel's curve popup and nothing on a statistics panel", async () => {
    await loadMarks();
    const ps = panels();
    useApp.setState({ datasets: [ds], activeId: "d1", composition: spatialComposition(ps) });
    render(<MultiPanelStage composition={spatialComposition(ps)} />);
    const cell = await screen.findByTestId("stat-panel-cell", {}, { timeout: 5000 });
    const [xy, stat] = [...document.querySelectorAll(".qzk-spatial-panel")];
    fireEvent.doubleClick(cell);
    expect(stat.contains(cell)).toBe(true);
    expect(useFigureDialog.getState().open).toBeNull();
    fireEvent.doubleClick(xy);
    expect(useFigureDialog.getState().open).toMatchObject({ kind: "panelCurve", index: 0 });
  });

  it("the page's exports refuse by name: no export button, and the command says why", async () => {
    const ps = panels().map((p) => ({ ...p, pageRect: { left: 0, top: 0, width: 0.5, height: 1 } }));
    expect(canExportSpatialPage(ps, { width: 4, height: 2, unit: "in" } as never)).toBe(false);
    useApp.setState({ datasets: [ds], activeId: "d1", composition: spatialComposition(ps) });
    await runExportSpatialPageCommand(() => useApp.getState());
    expect(useApp.getState().status).toMatch(/statistics panel \(a violin layer\)/);
  });
});
