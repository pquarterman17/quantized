// Pass 17 C3 (#1207): a decoded Origin tick increment is independent of the panel's pixel size, so a spatial page
// shrunk into a narrow window overprinted its tick labels. Every spatial panel now thins the decoded step to the
// density uPlot allows at the panel's size (`lib/thinFixedStep`): through the real stage, on every panel.

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

type SplitsFn = (u: unknown, axis: number, min: number, max: number, incr?: number) => number[];
const { created, MockUPlot } = vi.hoisted(() => {
  const created: { axes: { splits?: unknown }[] }[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: { axes: { splits?: unknown }[] }) { created.push(opts); }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));
class MockResizeObserver { observe(): void {} disconnect(): void {} }

const panel = (col: number) => ({ datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [0, 4] as [number, number], xStep: 0.2, yStep: 1, xLog: false, yLog: false, row: 0, col });
const COMPOSITION = spatialComposition([panel(0), panel(1)]);

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useApp.setState({
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["s"], units: [""], metadata: {} } }],
    activeId: "d1", composition: COMPOSITION,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useApp.setState({ composition: null });
});

describe("spatial panels thin a decoded tick step to their size", () => {
  it("every panel: the decoded 0.2 grid at room, every third tick when uPlot allows only 0.5", async () => {
    render(<MultiPanelStage composition={COMPOSITION} />);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
    for (const opts of created.slice(-2)) {
      const splits = opts.axes[0]!.splits as SplitsFn;
      expect(splits(null, 0, 0, 1, 0.1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]); // room: every decoded tick, as before
      expect(splits(null, 0, 0, 1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
      expect(splits(null, 0, 0, 1, 0.5)).toEqual([0, 0.6]); // cramped: whole multiples of the decoded step only
      const ysplits = opts.axes[1]!.splits as SplitsFn;
      expect(ysplits(null, 1, 0, 4, 2.5)).toEqual([0, 3]);
    }
  });
});
