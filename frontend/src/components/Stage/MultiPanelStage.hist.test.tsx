// F-255..F-264, the MAIN deliverable of phase 2: a histogram strip under a scatter, on a MULTI-panel page.
// The decoded figure family (a scatter layer and a histogram layer carrying proven `histBins`) goes through the real
// panel resolver (`resolveFigurePanels`), into the real `MultiPanelStage`; the strip's uPlot gets the bin EDGES as X
// and the heights as Y, with the edge-to-edge bar path, while the scatter panel keeps its rows.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { loadMarks, marks } from "../../lib/marksLoader";
import type { SpatialPanel } from "../../lib/multipanel";
import { resolveFigurePanels } from "../../lib/originSpatialPanels";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const { created, MockUPlot } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  const plots = livePlots<{ opts: { series?: { paths?: unknown }[] }; data: unknown[][] }>();
  const created = plots.live;
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: never, data: unknown[][]) {
      plots.add(this, { opts, data });
    }
    destroy(): void {
      plots.drop(this);
    }
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

const BINS = { begin: -30, end: 80, width: 20, closed: "left", lastBin: "full", norm: "count" } as const;
const meta = { origin_book: "Book1", origin_column_names: ["B", "C", "D"], x_column_name: "A" };
const ds: Dataset = {
  id: "d1",
  name: "Book1",
  data: {
    time: [1, 2, 3, 4, 5],
    // B: scatter Y; C, D: two columns binned by the strip (values ON interior edges, -10 / 10 / 30 / 50, and the begin edge)
    values: [[5, -30, 0], [6, -10, 10], [7, 10, 12], [8, 30, 12], [9, 50, 50]],
    labels: ["B", "C", "D"],
    units: ["", "", ""],
    metadata: meta,
  },
};
const fig = (layer: number, over: Partial<OriginFigure>): OriginFigure =>
  ({
    name: "Graph1", layer, x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: 1, annotations: [],
    ...over,
  }) as OriginFigure;
const family = [
  { id: "f1", stem: "s", datasetId: "d1", siblingIds: ["d1"], figure: fig(1, { curves: [{ book: "Book1", x: "A", y: "B", style: "scatter" }] }) },
  {
    id: "f2", stem: "s", datasetId: "d1", siblingIds: ["d1"],
    figure: fig(2, {
      x_from: -30, x_to: 90, y_from: 0, y_to: 3,
      curves: ["C", "D"].map((y) => ({ book: "Book1", x: "", y, plotType: "histogram" as const, histBins: BINS })),
    }),
  },
];

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

describe("a histogram strip on a multi-panel page", () => {
  it("resolves to a histogram series per binned column, with the page's own axes", () => {
    const panels = resolveFigurePanels(family, [ds])!;
    expect(panels).toHaveLength(2);
    expect(panels[1].yKeys).toEqual([1, 2]);
    expect(panels[1].seriesStyles?.[1]).toMatchObject({ hist: BINS, bars: true });
    expect(panels[1].xLim).toEqual([-30, 90]);
    expect(panels[0].seriesStyles?.[0]?.hist).toBeUndefined();
  });

  it("draws the strip from the bin edges and heights, and the scatter from its rows", async () => {
    await loadMarks();
    const panels = resolveFigurePanels(family, [ds])!.map((p, row): SpatialPanel => ({ ...p, row, col: 0 }));
    useApp.setState({ datasets: [ds], activeId: "d1", composition: spatialComposition(panels) });
    render(<MultiPanelStage composition={spatialComposition(panels)} />);
    await waitFor(() => expect(created.length).toBe(2));
    const [scatter, strip] = created;
    expect(scatter.data[0]).toEqual([1, 2, 3, 4, 5]);
    expect(strip.data[0]).toEqual([-30, -10, 10, 30, 50, 70, 90]);
    expect(strip.data[1]).toEqual([1, 1, 1, 1, 1, 0, 0]); // C = -30 -10 10 30 50: one per left-closed bin 0..4, the last edge 0
    expect(strip.data[2]).toEqual([0, 1, 3, 0, 1, 0, 0]); // D = 0 10 12 12 50
    expect(strip.opts.series?.[1].paths).toBe(marks()!.histPaths);
    expect(strip.opts.series?.[2].paths).toBe(marks()!.histPaths);
  });
});
