// Global fit: each series is weighted by its own bound Y uncertainty by default; None, a series without an
// error column, and the error-scaling switch change what the job is sent and what the result says.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { globalFitJob } from "../../../lib/api/globalFit";
import { pollJob } from "../../../lib/jobs";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useGlobalFit, type GlobalModel } from "./useGlobalFit";

vi.mock("../../../lib/api/globalFit", () => ({ globalFitJob: vi.fn(), compareDatasetsJob: vi.fn() }));
vi.mock("../../../lib/api/report", () => ({ reportEmit: vi.fn() }));
vi.mock("../../../lib/jobs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/jobs")>();
  return { ...actual, pollJob: vi.fn(), cancelJob: vi.fn() };
});

const ROLE = [{ channel: 3, target: 2, axis: "y" as const, side: "both" as const }, { channel: 4, target: 1, axis: "y" as const, side: "both" as const }];
const D: Dataset = {
  id: "d1", name: "run.dat",
  data: {
    time: [0, 1, 2, 3],
    values: [[0, 1, 2, 0.2, 0.1], [1, 3, 4, 0.2, 0.1], [2, 5, 8, 0.2, 0.1], [3, 7, 11, 0.2, 0.1]],
    labels: ["x", "decA", "decB", "sB", "sA"], units: ["", "", "", "", ""], metadata: {},
  },
  errorRoles: ROLE,
};
const MODEL: GlobalModel = { name: "Linear", paramNames: ["m", "b"], p0: [1, 0], lb: [null, null], ub: [null, null] };
const FIT = {
  paramNames: ["m", "b"], params: [[2, 1], [3, 1]], errors: [[0.1, 0.05], [0.2, 0.05]],
  shared: [], yFit: [[1, 3, 5, 7], [2, 4, 8, 11]], R2: [0.99, 0.98], RMSE: [0.1, 0.2], chiSqRed: 1.5, nTotal: 8, nFree: 4, exitFlag: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
  vi.mocked(pollJob).mockResolvedValue(FIT);
  useApp.setState({ datasets: [D], activeId: "d1", selectedIds: ["d1"], xKey: 0, yKeys: [1, 2], seriesOrder: null, errKeys: { 1: 4, 2: 3 }, fitOverlay: null, reports: [] });
});

async function run(mutate?: (r: { current: ReturnType<typeof useGlobalFit> }) => void) {
  const hook = renderHook(() => useGlobalFit(MODEL));
  if (mutate) act(() => mutate(hook.result));
  await act(() => hook.result.current.run());
  await waitFor(() => expect(hook.result.current.result).not.toBeNull());
  return { hook, req: vi.mocked(globalFitJob).mock.calls[0]![0] };
}

describe("useGlobalFit weighting", () => {
  it("sends each series' own bound error column by default", async () => {
    const { hook, req } = await run();
    expect(req.datasets.map((d) => d.dy)).toEqual([[0.1, 0.1, 0.1, 0.1], [0.2, 0.2, 0.2, 0.2]]);
    expect(req).not.toHaveProperty("scale_errors");
    expect(hook.result.current.result?.weighting).toMatch(/^Weighted by each series' own error column \(decA: sA, decB: sB\)/);
  });

  it("None sends no dy; scaling off sends scale_errors: false", async () => {
    const none = await run((r) => r.current.weighting.setChoice("none"));
    expect(none.req.datasets.every((d) => d.dy === undefined)).toBe(true);
    expect(none.hook.result.current.result?.weighting).toMatch(/None is selected/);
    vi.clearAllMocks();
    vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
    vi.mocked(pollJob).mockResolvedValue(FIT);
    const abs = await run((r) => r.current.weighting.setScaleErrors(false));
    expect(abs.req.scale_errors).toBe(false);
    expect(abs.req.datasets[0]!.dy).toBeDefined();
  });

  it("runs unweighted and names the series that has no error column", async () => {
    useApp.setState({ errKeys: { 1: 4 }, datasets: [{ ...D, errorRoles: [ROLE[1]!] }] });
    const { hook, req } = await run();
    expect(req.datasets.every((d) => d.dy === undefined)).toBe(true);
    expect(hook.result.current.result?.weighting).toBe("Unweighted: decB has no error column.");
  });

  it("marks a finished fit out of date when the weighting changes", async () => {
    const { hook } = await run();
    expect(hook.result.current.stale).toBe(false);
    act(() => hook.result.current.weighting.setChoice("none"));
    expect(hook.result.current.stale).toBe(true);
  });
});
