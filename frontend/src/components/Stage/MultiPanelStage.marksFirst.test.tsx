// A multi-panel Origin page applied FIRST in a session (right after the import, before any other graph) must draw every
// curve. A dashed Origin curve (`dash: "origin"`) is hidden by the series builder until the lazy marks chunk has landed
// (`marksLoader.usesMarks`), and the stage only asked for that chunk when the WINDOW's styles needed it, not the styles the
// page's own panels carry: the dashed right-axis curves of Moke Graph10 panel (b) sat in the legend and never on the canvas,
// until some other graph happened to load the chunk. This file runs in its own module registry, so the chunk is not loaded.
// The path is the real one: `applyOriginFigure` writes the panels, the stage draws them.

import { render, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SpatialComposition } from "../../lib/composition";
import { marks } from "../../lib/marksLoader";
import type { Dataset, DataStruct, OriginFigure } from "../../lib/types";
import { loadOriginApplyLibs } from "../../store/originApplyLibs";
import { useActiveDataset, useApp } from "../../store/useApp";
import RealMultiPanelStage from "./MultiPanelStage";
import { useEffectiveComposition } from "./useEffectiveComposition";

function MultiPanelStage() {
  const active = useActiveDataset();
  const composition = useEffectiveComposition(active);
  return <RealMultiPanelStage composition={composition} />;
}

const { created, MockUPlot } = vi.hoisted(() => {
  const created: { opts: { series: { width?: number; points?: { show?: boolean } }[] } }[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: never, data: unknown) {
      created.push({ opts, data } as never);
    }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const book = (name: string): DataStruct => ({
  time: [1, 2, 3],
  values: [[10], [20], [30]],
  labels: [`${name} y`],
  units: [""],
  metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B"] },
});
const datasets: Dataset[] = [
  { id: "d1", name: "P:B1", data: book("B1") },
  { id: "d2", name: "P:B2", data: book("B2") },
];
const frame = (top: number, bottom: number) => ({ left: 100, top, right: 900, bottom });
const layer = (id: string, n: number, bookName: string, lineStyle: "solid" | "dashed"): { id: string; stem: string; datasetId: string; siblingIds: string[]; figure: OriginFigure } => ({
  id, stem: "P", datasetId: `d${n}`, siblingIds: ["d1", "d2"],
  figure: {
    name: "G", layer: n, frame: n === 1 ? frame(100, 500) : frame(500, 900),
    x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 40, y_log: false,
    n_curves: 1, annotations: [] as string[],
    curves: [{ book: bookName, x: "A", y: "B", style: "line", lineWidth: 3, lineStyle }],
  } as OriginFigure,
});

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useApp.setState({
    datasets, activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, y2Keys: null, hiddenChannels: [], composition: null, stackMode: false,
    originFigures: [layer("L1", 1, "B1", "solid"), layer("L2", 2, "B2", "dashed")],
  });
});

describe("a page applied before any other graph", () => {
  it("draws its dashed curves once the marks chunk has landed, not only in the legend", async () => {
    expect(marks()).toBeNull(); // the first graph of a session: nothing loaded the chunk
    useApp.getState().applyOriginFigure("L1");
    const c = useApp.getState().composition as SpatialComposition;
    expect(c.panels.map((p) => p.seriesStyles?.[0]?.dash)).toEqual([undefined, "origin"]);
    render(<MultiPanelStage />);
    // The last pair of cells built is the settled page: the solid layer, then the dashed one drawn with its width.
    await waitFor(() => {
      const [solid, dashed] = created.slice(-2);
      expect(solid.opts.series[1].width).toBe(3);
      expect(dashed.opts.series[1].width).toBe(3);
    });
    expect(marks()).not.toBeNull();
  });
});
