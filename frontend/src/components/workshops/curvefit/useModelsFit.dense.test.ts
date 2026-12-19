// ODE and convolution fits are drawn smooth: the overlay carries a dense grid answered by the backend calling the fit's own
// solver at the fitted parameters (routes/fitting_models.py), never by a copy of the model maths here (lib/fitDense.ts).

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convolutionFit, convolutionGrid, odeFit, odeGrid } from "../../../lib/api/fitModels";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useModelsFit } from "./useModelsFit";

vi.mock("../../../lib/api/fitModels", () => ({
  convolutionFit: vi.fn(), convolutionGrid: vi.fn(), odeFit: vi.fn(), odeGrid: vi.fn(), piecewiseFit: vi.fn(),
}));

const DS: Dataset = {
  id: "d1", name: "run.dat",
  data: { time: [0, 1, 2, 3], values: [[2], [1.2], [0.7], [0.4]], labels: ["y"], units: [""], metadata: {} },
};
const bits = { residuals: [0, 0, 0, 0], rss: 0, rSquared: 1, nPoints: 4, success: true, message: "" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(odeFit).mockResolvedValue({ ...bits, model: "first_order", observe: null, paramNames: ["k", "y0"], params: [0.5, 2], errors: [0, 0], held: [], yFit: [2, 1.2, 0.7, 0.4] });
  vi.mocked(odeGrid).mockImplementation(async (req) => ({ yFit: req.grid.map((t) => 2 * Math.exp(-0.5 * t)) }));
  vi.mocked(convolutionFit).mockResolvedValue({ ...bits, params: [1, 1.5, 0.5], errors: [0, 0, 0], paramNames: ["a", "c", "w"], fitSigma: false, instrumentSigma: 0.3, yFit: [2, 1.2, 0.7, 0.4] });
  vi.mocked(convolutionGrid).mockImplementation(async (req) => ({ yFit: req.grid.map((t) => 2 - 0.5 * t) }));
  useApp.setState({ datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, fitOverlay: null });
});

describe("ODE fit on a dense grid", () => {
  it("asks the backend for the fit's own curve at the fitted parameters, started from the fitted x", async () => {
    const { result } = renderHook(() => useModelsFit("Linear", undefined));
    act(() => result.current.set({ mode: "ode" }));
    await act(() => result.current.go());
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    const req = vi.mocked(odeGrid).mock.calls[0]![0];
    expect(req).toMatchObject({ model: "first_order", params: [0.5, 2], x: [0, 1, 2, 3] });
    const overlay = useApp.getState().fitOverlay!;
    expect(overlay.y).toEqual([2, 1.2, 0.7, 0.4]);
    expect(overlay.dense!.x.length).toBeGreaterThan(100);
    overlay.dense!.y.forEach((v, i) => expect(v).toBeCloseTo(2 * Math.exp(-0.5 * overlay.dense!.x[i]!), 9));
  });
  it("keeps the rows' curve when the backend cannot answer", async () => {
    vi.mocked(odeGrid).mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useModelsFit("Linear", undefined));
    act(() => result.current.set({ mode: "ode" }));
    await act(() => result.current.go());
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(useApp.getState().fitOverlay!.dense).toBeUndefined();
  });
});

describe("convolution fit on a dense grid", () => {
  it("sends the model's own parameters and the instrument width the fit used", async () => {
    const { result } = renderHook(() => useModelsFit("Gaussian", undefined));
    act(() => result.current.set({ mode: "convolution", sigma: "0.3" }));
    await act(() => result.current.go());
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(vi.mocked(convolutionGrid).mock.calls[0]![0]).toMatchObject({ model: "Gaussian", params: [1, 1.5, 0.5], sigma: 0.3, x: [0, 1, 2, 3] });
    expect(useApp.getState().fitOverlay!.dense!.x.length).toBeGreaterThan(100);
  });
  it("leaves a fitted width off the model's parameters", async () => {
    vi.mocked(convolutionFit).mockResolvedValue({ ...bits, params: [1, 1.5, 0.5, 0.25], errors: [0, 0, 0, 0], paramNames: ["a", "c", "w", "sigma_instr"], fitSigma: true, instrumentSigma: 0.25, yFit: [2, 1.2, 0.7, 0.4] });
    const { result } = renderHook(() => useModelsFit("Gaussian", undefined));
    act(() => result.current.set({ mode: "convolution", sigma: "0.3", fitSigma: true }));
    await act(() => result.current.go());
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(vi.mocked(convolutionGrid).mock.calls[0]![0]).toMatchObject({ params: [1, 1.5, 0.5], sigma: 0.25 });
  });
});
