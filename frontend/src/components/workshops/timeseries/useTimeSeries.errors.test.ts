// A time-series result that holds the observed series keeps the source's bound error column on it
// (unchanged); the smoothed / modelled columns carry none, and the note says so.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../../../store/useApp";
import { useTimeSeries } from "./useTimeSeries";

const api = vi.hoisted(() => ({ tsCorrelogram: vi.fn(), tsStationarity: vi.fn(), tsDecompose: vi.fn(), tsChangepoint: vi.fn(), tsArima: vi.fn() }));
vi.mock("../../../lib/api/timeseries", () => api);

const N = 24;
const Y = Array.from({ length: N }, (_, i) => Math.sin(i / 3));
const SIGMA = Array.from({ length: N }, (_, i) => 0.01 + 0.001 * i);
const META = { dt: 1, irregular: false, n: N };
const outputs = () => useApp.getState().datasets.filter((d) => d.id !== "d1");

function load(errUnit = "Pa") {
  useApp.setState({
    datasets: [{
      id: "d1", name: "log.dat",
      data: { time: Y.map((_, i) => i), values: Y.map((v, i) => [v, SIGMA[i]]), labels: ["pressure", "pressure err"], units: ["Pa", errUnit], metadata: { x_column_name: "t" } },
      errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }],
    }],
    activeId: "d1", status: "", analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [], recalcMode: "manual",
  });
}

async function commitTab(tab: "decompose" | "arima" | "correlogram") {
  const hook = renderHook(() => useTimeSeries());
  act(() => hook.result.current.setTab(tab));
  await act(async () => { await hook.result.current.run(); });
  act(() => hook.result.current.commit());
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  load();
  api.tsDecompose.mockResolvedValue({
    ...META, model: "additive", period: 12, trend: Y.map(() => 0.1), seasonal: Y.map(() => 0.2), residual: Y.map(() => 0.3),
    seasonal_figure: [0], seasonal_strength: 0.5,
  });
  api.tsArima.mockResolvedValue({
    ...META, order: [1, 0, 0], trend: "c", params: [], sigma2: 1, loglik: 0, aic: 0, bic: 0, alpha: 0.05, notes: [],
    fitted: Y.map(() => 0.1), residual: Y.map(() => 0.2), forecast: { mean: [1, 2, 3], lower: [0, 1, 2], upper: [2, 3, 4] },
  });
  api.tsCorrelogram.mockResolvedValue({ ...META, alpha: 0.05, lags: [0, 1], acf: [1, 0.5], pacf: [1, 0.5], white_noise_band: 0.3, acf_bartlett_band: [null, 0.3], pacf_band: 0.3, ljung_box: [] });
});

describe("time series keeps the observed series' error", () => {
  it("Decompose: the observed column keeps its sigma unchanged; trend, seasonal, remainder have none", async () => {
    const { result } = await commitTab("decompose");
    const out = outputs()[0];
    expect(out.data.labels).toEqual(["pressure", "trend", "seasonal", "remainder", "pressure err"]);
    expect(out.data.values.map((r) => r[4])).toEqual(SIGMA);
    expect(out.errorRoles).toEqual([{ channel: 4, target: 0, axis: "y", side: "both" }]);
    expect(result.current.done).toMatch(/error column kept unchanged on the observed series/);
    expect(result.current.done).toMatch(/trend, seasonal and remainder carry no error/);
  });

  it("ARIMA: a forecast row has no measurement, so no error", async () => {
    await commitTab("arima");
    const out = outputs()[0];
    const col = out.data.labels.indexOf("pressure err");
    expect(out.data.values).toHaveLength(N + 3);
    expect(out.data.values.slice(0, N).map((r) => r[col])).toEqual(SIGMA);
    expect(out.data.values.slice(N).every((r) => Number.isNaN(r[col]))).toBe(true);
  });

  it("drops an error whose unit contradicts the series, and says so", async () => {
    load("K");
    const { result } = await commitTab("decompose");
    expect(outputs()[0].data.labels).toEqual(["pressure", "trend", "seasonal", "remainder"]);
    expect(result.current.done).toMatch(/error column dropped/);
  });

  it("ACF/PACF describe the series, not a copy of it: nothing is carried and nothing is said", async () => {
    const { result } = await commitTab("correlogram");
    expect(outputs()[0].data.labels).not.toContain("pressure err");
    expect(result.current.done).not.toMatch(/error/);
  });
});
