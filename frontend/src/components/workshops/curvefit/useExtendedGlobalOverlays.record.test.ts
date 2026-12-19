// "Extend the curve across all the data" on a global fit: the drawn curve has more rows than the fitted one, so the
// durable record (lib/fitCurveRecord.ts) follows the rows that are DRAWN -- the extended rows while extended, the fitted
// rows again when the toggle goes off -- or a saved figure of the extended curve reopened unnamed and kinked.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitBands } from "../../../lib/api/fitStats";
import { curveDigest, readFitCurveRecord } from "../../../lib/fitCurveRecord";
import type { Dataset, FitOverlay } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useExtendCurve } from "./useExtendFitCurve";
import { useExtendedGlobalOverlays } from "./useExtendedGlobalOverlays";
import type { GlobalFitRun, GlobalModel } from "./useGlobalFit";

vi.mock("../../../lib/api/fitStats", () => ({ fitBands: vi.fn() }));

const xs = Array.from({ length: 10 }, (_, i) => i);
const line = (x: number): number => 1 + 2 * x;
const ds: Dataset = { id: "d1", name: "a.csv", data: { time: xs, values: xs.map((x) => [line(x)]), labels: ["y"], units: [""], metadata: {} } };
const model: GlobalModel = { name: "my line", equation: "a + b*x", paramNames: ["a", "b"], p0: [1, 1], lb: [-10, -10], ub: [10, 10] };
// Fitted over rows 3..6 only; the rest of the curve is blank.
const fitted: FitOverlay = { datasetId: "d1", binding: { yKey: 0, xKey: null }, y: xs.map((x) => (x >= 3 && x <= 6 ? line(x) : null)), curveFit: true };
const run: GlobalFitRun = {
  weighting: "", members: [{ datasetId: "d1", yKey: 0 } as never], overlays: [fitted],
  fit: { paramNames: ["a", "b"], params: [[1, 2]], errors: [[0.1, 0.1]], shared: [], yFit: [[]], R2: [1], RMSE: [0], chiSqRed: 1, nTotal: 4, nFree: 2, exitFlag: 1 } as never,
};

beforeEach(() => {
  vi.mocked(fitBands).mockReset().mockImplementation(async (req) => ({ yFit: (req.x as number[]).map(line) }) as never);
  useExtendCurve.setState({ on: false });
  useApp.setState({ datasets: [ds], analysisResults: [] });
});

const digest = (): string | undefined => readFitCurveRecord(useApp.getState().analysisResults, "d1", 0)?.digest;

describe("global fit extended across all the data", () => {
  it("records the extended rows while extended and the fitted rows again when the toggle goes off", async () => {
    const { result, rerender } = renderHook(() => useExtendedGlobalOverlays(run, false, [model], [ds]));
    expect(result.current).toBeNull();
    act(() => useExtendCurve.setState({ on: true }));
    rerender();
    await waitFor(() => expect(result.current?.overlays[0]?.y.filter((v) => v !== null)).toHaveLength(10));
    const extendedRows = result.current!.overlays[0]!.y;
    await waitFor(() => expect(digest()).toBe(curveDigest(extendedRows)));
    expect(digest()).not.toBe(curveDigest(fitted.y));
    expect(readFitCurveRecord(useApp.getState().analysisResults, "d1", 0)?.recipe).toEqual({ kind: "model", equation: "a + b*x", params: [1, 2] });

    act(() => useExtendCurve.setState({ on: false }));
    rerender();
    await waitFor(() => expect(digest()).toBe(curveDigest(fitted.y)));
  });

  it("an out-of-date fit publishes nothing", async () => {
    useExtendCurve.setState({ on: true });
    renderHook(() => useExtendedGlobalOverlays(run, true, [model], [ds]));
    await new Promise((r) => setTimeout(r, 50));
    expect(useApp.getState().analysisResults).toHaveLength(0);
  });
});
