// An imported page's legend above a panel's frame is given room there only while the legend is shown: hidden, the panels
// must not stay shrunk under a blank band.

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { defaultPlotView } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import { BackgroundStackWindow } from "../windows/BackgroundAltModes";
import MultiPanelStage from "./MultiPanelStage";

const { reserve } = vi.hoisted(() => ({ reserve: vi.fn() }));
vi.mock("../../lib/legendAboveRoom", async (load) => ({ ...(await load<object>()), reserveAbove: reserve }));
vi.mock("uplot", () => ({ default: class { scales = { x: { min: 0, max: 1 } }; destroy(): void {} setSize(): void {} setScale(): void {} } }));
class MockResizeObserver { observe(): void {} disconnect(): void {} }

const panel = (col: number) => ({ datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [0, 4] as [number, number], xStep: 0.2, yStep: 1, xLog: false, yLog: false, row: 0, col, legendFrameXY: [0.5, -1] as [number, number], legendTitle: "Field" });
const COMPOSITION = spatialComposition([panel(0), panel(1)]);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useApp.setState({
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["s"], units: [""], metadata: {} } }],
    activeId: "d1", composition: COMPOSITION, showLegend: false,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useApp.setState({ composition: null, showLegend: true });
});

describe("room for a panel legend above its frame", () => {
  it("is taken only while the legend is shown", async () => {
    const view = render(<MultiPanelStage composition={COMPOSITION} />);
    await waitFor(() => expect(view.container.querySelectorAll(".qzk-spatial-legend-layer").length).toBe(2));
    expect(reserve).not.toHaveBeenCalled();
    const before = view.container.querySelector(".qzk-spatial-panel");
    act(() => useApp.setState({ showLegend: true }));
    await waitFor(() => expect(view.container.querySelector(".qzk-spatial-panel")).not.toBe(before)); // laid out again
    expect(reserve.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});

// round four, finding 10: a window out of focus reserved the hidden legend's room, so its plots jumped on refocusing
describe("a background window's panels", () => {
  it("reserve no room for a hidden legend", async () => {
    reserve.mockClear();
    const view = { ...defaultPlotView(), showLegend: false };
    const shown = render(<BackgroundStackWindow dataset={useApp.getState().datasets[0]!} view={view} composition={COMPOSITION} />);
    await waitFor(() => expect(shown.container.querySelectorAll(".qzk-spatial-panel").length).toBe(2));
    expect(reserve).not.toHaveBeenCalled();
  });
});
