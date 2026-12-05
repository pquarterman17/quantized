// A large imported page fetches each spatial panel's own data; while that runs the stage is blank, so the
// status bar's existing busy sign (store/pendingOps, shown past its age gate) names it, and it ends with the fetch.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { usePendingOps } from "../../store/pendingOps";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const { release, gate } = vi.hoisted(() => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  return { release, gate };
});
vi.mock("./spatialPanelFetch", async (orig) => {
  const real = await orig<typeof import("./spatialPanelFetch")>();
  return { ...real, fetchSpatialPanel: async (...a: Parameters<typeof real.fetchSpatialPanel>) => { await gate; return real.fetchSpatialPanel(...a); } };
});
vi.mock("uplot", () => ({ default: class { scales = { x: { min: 0, max: 1 } }; destroy(): void {} setSize(): void {} setScale(): void {} } }));
class MockResizeObserver { observe(): void {} disconnect(): void {} }

const panel = (col: number) => ({ datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [0, 4] as [number, number], xStep: 0.2, yStep: 1, xLog: false, yLog: false, row: 0, col });
const COMPOSITION = spatialComposition([panel(0), panel(1)]);
const labels = () => usePendingOps.getState().ops.map((o) => o.label);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useApp.setState({
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["s"], units: [""], metadata: {} } }] as never,
    activeId: "d1", composition: COMPOSITION,
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); useApp.setState({ composition: null }); });

describe("a spatial page that is still fetching shows the busy sign", () => {
  it("registers a Loading page operation while the panels fetch and drops it when they land", async () => {
    render(<MultiPanelStage composition={COMPOSITION} />);
    await waitFor(() => expect(labels()).toContain("Loading page…"));
    release();
    await waitFor(() => expect(labels()).not.toContain("Loading page…"));
  });
});
