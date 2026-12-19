// One result per fit the user ran: a robust, ODR or York run writes one fit-curve record (a re-run replaces it); a setting
// change, a stale preview and turning "extend across all data" on and off add none; none takes an undo step.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { robustFit } from "../../../lib/api/fitRobust";
import { fitBands, odrFit, yorkFit } from "../../../lib/api/fitStats";
import type { Dataset, FitModel } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useExtendCurve } from "./useExtendFitCurve";
import { useExtendedGlobalOverlays } from "./useExtendedGlobalOverlays";
import { useOdrFit } from "./useOdrFit";
import { useRobustFit } from "./useRobustFit";

vi.mock("../../../lib/api/fitRobust", () => ({ robustFit: vi.fn(), quantileFit: vi.fn() }));
vi.mock("../../../lib/api/fitStats", () => ({ odrFit: vi.fn(), yorkFit: vi.fn(), fitBands: vi.fn() }));

const DS: Dataset = {
  id: "d1", name: "run.dat",
  data: { time: [0, 1, 2, 3], values: [[0, 0.1, 1, 0.2], [1, 0.1, 3, 0.2], [2, 0.1, 5, 0.2], [3, 0.1, 7, 0.2]], labels: ["x", "ex", "y", "ey"], units: ["", "", "", ""], metadata: {} },
  errorRoles: [{ channel: 1, target: -1, axis: "x", side: "both" }, { channel: 3, target: 2, axis: "y", side: "both" }],
};
const MODEL: FitModel = { name: "Linear", category: "poly", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [null, null], ub: [null, null] };
const records = () => useApp.getState().analysisResults.filter((r) => r.producer.id === "fit-curve");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(robustFit).mockResolvedValue({ params: [2, 1], errors: [0.1, 0.2], paramNames: ["m", "b"], yFit: [1, 3, 5, 7], residuals: [0, 0, 0, 0], robustWeights: [1, 1, 1, 1], outliers: [], nPoints: 4 });
  vi.mocked(odrFit).mockResolvedValue({ slope: 2, intercept: 1, slopeErr: 0.1, interceptErr: 0.2, lambda: 1, rss: 0, rmse: 0, n: 4 });
  vi.mocked(yorkFit).mockResolvedValue({ slope: 2, intercept: 1, slopeErr: 0.1, interceptErr: 0.2, slopeErrScaled: 0.1, interceptErrScaled: 0.2, chiSq: 1, mswd: 1, dof: 2, n: 4, nIter: 3 });
  vi.mocked(fitBands).mockImplementation(async (req) => ({ yFit: (req.x as number[]).map((x) => 2 * x + 1) }) as never);
  useExtendCurve.setState({ on: false });
  useApp.setState({ datasets: [DS], activeId: "d1", xKey: 0, yKeys: [2], seriesOrder: null, errKeys: {}, fitOverlay: null, analysisResults: [], history: [], future: [] });
});

describe("fit-curve records are one per fit the user ran", () => {
  it("robust: a run writes one, a setting change writes none, a re-run replaces it; no undo step", async () => {
    const { result } = renderHook(() => useRobustFit("Linear", MODEL));
    expect(records()).toHaveLength(0);
    await act(() => result.current.go());
    await waitFor(() => expect(records()).toHaveLength(1));
    act(() => result.current.set({ loss: "huber" }));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(robustFit).toHaveBeenCalledTimes(1); // the change ran nothing
    expect(records()).toHaveLength(1);
    await act(() => result.current.go());
    await waitFor(() => expect(records()[0]!.name).toMatch(/huber/));
    expect(records()).toHaveLength(1);
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("ODR then York: one record for the line on this curve, replaced by the second run", async () => {
    const { result } = renderHook(() => useOdrFit());
    await act(() => result.current.run());
    await waitFor(() => expect(records()).toHaveLength(1));
    expect(records()[0]!.name).toMatch(/ODR/);
    act(() => result.current.setWeighting("york"));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(records()).toHaveLength(1); // choosing York ran nothing
    await act(() => result.current.run());
    await waitFor(() => expect(records()[0]!.name).toMatch(/York/));
    expect(records()).toHaveLength(1);
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("extending a global fit across all the data and back adds no result", async () => {
    const own = { datasetId: "d1", binding: { yKey: 2, xKey: 0 }, y: [1, 3, null, null] as (number | null)[], curveFit: true as const };
    const run = {
      weighting: "", members: [{ datasetId: "d1", yKey: 2 } as never], overlays: [own],
      fit: { paramNames: ["a", "b"], params: [[1, 2]], errors: [[0, 0]], shared: [], yFit: [[]], R2: [1], RMSE: [0], chiSqRed: 1, nTotal: 4, nFree: 2, exitFlag: 1 } as never,
    };
    const model = { name: "my line", equation: "a + b*x", paramNames: ["a", "b"], p0: [1, 1], lb: [null, null], ub: [null, null] } as never;
    const { rerender } = renderHook(() => useExtendedGlobalOverlays(run, false, [model], [DS]));
    act(() => useExtendCurve.setState({ on: true }));
    rerender();
    await waitFor(() => expect(records()).toHaveLength(1));
    act(() => useExtendCurve.setState({ on: false }));
    rerender();
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(records()).toHaveLength(1);
    expect(useApp.getState().history).toHaveLength(0);
  });
});
