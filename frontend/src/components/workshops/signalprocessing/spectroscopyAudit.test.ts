// Regressions from the spectroscopy audit.
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fftAxisOf, fftEvenGrid } from "../../../lib/gadgetFftColumn";
import type { SignalRange } from "../../../lib/signalRange";
import type { DataStruct, Dataset } from "../../../lib/types";
import { callBaseline } from "../baseline/baselineCall";
import { baselineSeed } from "../baseline/baselineReopen";
import { createBaselineAdapter, DEFAULT_BASELINE_SETTINGS } from "../baseline/presetAdapter";
import type { BaselineParams } from "../baseline/useBaseline";
import { trendStruct } from "../peaks/batchIntegrate";
import { seOutputs } from "../spectroextras/spectroOutputs";
import { DEFAULT_SPECTRAL_SETTINGS, validateSpectralSettings } from "./spectralSettings";
import { useSpectrogramRun } from "./useSpectrogramRun";

const api = vi.hoisted(() => ({
  estimate: vi.fn(async (_body: object) => ({ baseline: [] })),
  modpoly: vi.fn(async (_body: object) => ({ baseline: [] })),
  spectrogram: vi.fn(async (req: { dataset: DataStruct }) => req.dataset),
}));
vi.mock("../../../lib/api", async (orig) => ({ ...(await orig<object>()), baselineEstimate: api.estimate, baselineModPoly: api.modpoly }));
vi.mock("../../../lib/api/baseline", async (orig) => ({ ...(await orig<object>()), baselineEstimate: api.estimate, baselineModPoly: api.modpoly }));
vi.mock("../../../lib/api/spectrogram", () => ({ runSpectrogram: api.spectrogram }));

const data = (n: number): DataStruct => ({
  time: Array.from({ length: n }, (_, i) => i), values: Array.from({ length: n }, (_, i) => [i % 3]),
  labels: ["s"], units: ["V"], metadata: {},
});
const params = { maxWindowDeg: 7 } as BaselineParams;

beforeEach(() => vi.clearAllMocks());

describe("baseline requests", () => {
  it("SNIP sends the window the user typed", async () => {
    await callBaseline("snip", [1, 2, 3], [1, 2, 1], params, []);
    expect(api.estimate.mock.calls[0]?.[0]).toMatchObject({ max_window_deg: 7 });
  });
});

describe("modpoly Fit against X", () => {
  it("sends X only when switched on", async () => {
    await callBaseline("modpoly", [1, 2, 4], [1, 2, 1], { ...params, order: 2, fitX: 0 }, []);
    await callBaseline("modpoly", [1, 2, 4], [1, 2, 1], { ...params, order: 2, fitX: 1 }, []);
    expect(api.modpoly.mock.calls[0]?.[0]).not.toHaveProperty("x");
    expect(api.modpoly.mock.calls[1]?.[0]).toMatchObject({ x: [1, 2, 4] });
  });

  it("reads as off in a preset or result saved before it existed", () => {
    const adapter = createBaselineAdapter({} as never);
    const { fitX: _fitX, ...old } = DEFAULT_BASELINE_SETTINGS;
    expect(adapter.migrate?.[1]?.run?.({ ...old, method: "modpoly" })).toMatchObject({ fitX: 0 });
    const defaults = { order: 5, anchorMethod: "pchip" } as BaselineParams;
    expect(baselineSeed({ method: "modpoly", params: { order: 3 } }, defaults)?.params).not.toHaveProperty("fitX");
    expect(baselineSeed({ method: "modpoly", params: { order: 3, fitX: 1 } }, defaults)?.params.fitX).toBe(1);
  });
});

describe("spectrogram preview", () => {
  it("recomputes when the signal range changes", async () => {
    const dataset = { id: "d1", name: "d", data: data(64) } as Dataset;
    const request = { channel: 0, segment_len: 16 } as never;
    const range = (hi: number) => ({ input: data(hi), range: { x: [0, hi - 1] } as unknown as SignalRange });
    const { result, rerender } = renderHook(({ sub }) => useSpectrogramRun(dataset, request, sub), { initialProps: { sub: range(64) } });
    await waitFor(() => expect(result.current.result?.time.length).toBe(64));
    rerender({ sub: range(32) });
    await waitFor(() => expect(result.current.result?.time.length).toBe(32));
  });
});

describe("output units and refusals", () => {
  it("names the FFT axis", () => {
    expect(fftAxisOf("s").x_column_unit).toBe("1/s");
    expect(fftAxisOf("cm^-1").x_column_unit).toBe("cm");
    expect(fftAxisOf("").x_column_unit).toBe("");
  });
  const axis = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));
  it.each([
    ["timing jitter", axis(1000, (i) => i * 0.1 + 0.002 * Math.sin(i * 12.9898))],
    ["a step of 1/30 rounded to 3 decimals", axis(1000, (i) => Math.round((i / 30) * 1000) / 1000)],
    ["a step of 0.0125 rounded to 3 decimals", axis(1000, (i) => Math.round(i * 12.5) / 1000)],
  ])("transforms %s on the even grid with the mean step", (_name, x) => {
    const grid = fftEvenGrid(x)!;
    expect(grid).toHaveLength(x.length);
    expect(grid[0]).toBe(x[0]);
    expect(grid[999]).toBeCloseTo(x[999]!, 9);
    expect(grid[1]! - grid[0]!).toBeCloseTo((x[999]! - x[0]!) / 999, 12);
  });
  it.each([
    ["one missing row", axis(1000, (i) => (i < 500 ? i : i + 1) * 0.1)],
    ["a missing row near the start", axis(1000, (i) => (i < 1 ? i : i + 1) * 0.1)],
    ["a change of step", [0, 0.1, 0.2, 1.2, 2.2]],
    ["a single X value", [1, 1, 1, 1]],
    ["a non-finite X", [0, 1, 2, Infinity]],
  ])("refuses %s", (_name, x) => {
    expect(fftEvenGrid(x)).toBeNull();
  });
  it("keeps units on a spectroscopy-extras worksheet", () => {
    const input = { x: [1, 2], channels: [{ index: 0, label: "a", y: [1, 2], unit: "counts" }], xLabel: "k", xUnit: "cm^-1" };
    const [out] = seOutputs({ tab: "fsd", runs: [{ label: "a", res: { y: [1, 2], info: {} } as never }] }, input, "s");
    expect(out?.data.units).toEqual(["counts"]);
    expect(out?.data.metadata.x_column_unit).toBe("cm^-1");
  });
  it("puts units on the batch peak trend", () => {
    const { data: trend } = trendStruct([], [{ lo: 1, hi: 2 }], [], new Map(), null, {
      baseline: "linear", aligned: false, channels: { x: "E", y: "I" }, units: { x: "eV", y: "counts" }, ranAt: "",
    });
    expect(trend.units).toEqual(["counts·eV", "eV", "eV"]);
  });
  it("refuses a flat-top filter window but not a flat-top spectrum", () => {
    const s = { ...DEFAULT_SPECTRAL_SETTINGS, window: "flattop" as const };
    expect(validateSpectralSettings("filter", s, [0])).toContain("flat-top");
    expect(validateSpectralSettings("fft", s, [0])).toBe("");
  });
});
