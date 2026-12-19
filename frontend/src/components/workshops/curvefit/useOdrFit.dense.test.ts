// The ODR / York line is drawn smooth: its overlay carries a dense grid evaluated by the backend's model evaluator
// ("Linear" at slope, intercept), never by a copy of the line's maths here (lib/fitDense.ts).

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitBands, odrFit, yorkFit, type OdrResult } from "../../../lib/api/fitStats";
import { polynomialModel } from "../../../lib/fitDenseModel";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useOdrFit } from "./useOdrFit";

vi.mock("../../../lib/api/fitStats", () => ({ odrFit: vi.fn(), yorkFit: vi.fn(), fitBands: vi.fn() }));

const DS: Dataset = {
  id: "d1", name: "run.dat",
  data: { time: [0, 1, 2, 3], values: [[1, 0.1, 3], [2, 0.1, 5], [3, 0.2, 7], [4, 0.1, 9]], labels: ["x", "ex", "y"], units: ["", "", ""], metadata: {} },
  errorRoles: [{ channel: 1, target: -1, axis: "x", side: "both" }],
};
const FIT: OdrResult = { slope: 2, intercept: 1, slopeErr: 0.1, interceptErr: 0.2, lambda: 2, rss: 0.1, rmse: 0.1, n: 4 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(odrFit).mockResolvedValue(FIT);
  vi.mocked(yorkFit).mockReset();
  vi.mocked(fitBands).mockImplementation(async (req) => ({ yFit: req.x.map((x) => req.params[0]! * x + req.params[1]!) } as never));
  useApp.setState({ datasets: [DS], activeId: "d1", xKey: 0, yKeys: [2], seriesOrder: null, errKeys: {}, fitOverlay: null });
});

describe("ODR line on a dense grid", () => {
  it("evaluates the Linear model at the fitted slope and intercept and keeps the rows' curve", async () => {
    const { result } = renderHook(() => useOdrFit());
    await act(() => result.current.run());
    await waitFor(() => expect(result.current.result).toEqual(FIT));
    expect(fitBands).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fitBands).mock.calls[0]![0]).toMatchObject({ model: "Linear", params: [2, 1], covar: null });
    const overlay = useApp.getState().fitOverlay!;
    expect(overlay.y).toEqual([3, 5, 7, 9]);
    expect(overlay.dense!.x.length).toBeGreaterThan(100);
    overlay.dense!.y.forEach((v, i) => expect(v).toBeCloseTo(2 * overlay.dense!.x[i]! + 1, 9));
  });
  it("draws the rows when the evaluator cannot answer", async () => {
    vi.mocked(fitBands).mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useOdrFit());
    await act(() => result.current.run());
    await waitFor(() => expect(result.current.result).toEqual(FIT));
    expect(useApp.getState().fitOverlay?.dense).toBeUndefined();
  });
});

describe("polynomialModel", () => {
  it("is the coefficients, lowest power first, as an equation the evaluator reads", () => {
    expect(polynomialModel([1, 2, 3])).toEqual({ equation: "c0 + c1*x + c2*x^2", params: [1, 2, 3] });
    expect(polynomialModel([5])).toEqual({ equation: "c0", params: [5] });
  });
  it("is nothing for no or non-finite coefficients", () => {
    expect(polynomialModel(undefined)).toBeNull();
    expect(polynomialModel([])).toBeNull();
    expect(polynomialModel([1, null])).toBeNull();
    expect(polynomialModel([1, Number.NaN])).toBeNull();
  });
});
