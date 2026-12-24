import { describe, expect, it, vi } from "vitest";

import { combinePlot } from "../components/workshops/combinescans/combinePlot";
import type { CombineCurve } from "./api/combineScans";

vi.mock("./api/combineScans", () => ({
  combineScans: vi.fn(() => {
    const curve: CombineCurve = {
      x: [1, 2, 3], y: [1000, 400, 100], err: [30, 20, 10], source: [0, 0, 1], nPooled: [1, 1, 1], dx: [null, null, null],
      scans: [{ name: "a", n: 3, scale: 1, scaleErr: 0, scaleSource: "reference", nOutsideBackground: 0, nOneSided: 0, nNegative: 0 }],
      order: [0], seams: [], reference: "a", notes: [], nNegative: 0, nOutsideBackground: 0, plateau: null,
      scanCurves: [{ name: "a", x: [1, 2], y: [1000, 400] }, { name: "b", x: [2, 3], y: [400, 100] }],
    };
    return Promise.resolve({ curves: { "": curve } });
  }),
}));

import { DEFAULT_COMBINE_OPTIONS, computeCombine, type CombineOptions, type CombineParams } from "./transformCombine";

const input = { name: "a.dat", data: { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["Intensity"], units: ["cps"], metadata: {} } };
const params = (o: Partial<CombineOptions>): CombineParams => ({ op: "combine", channels: [], nScans: 1, specs: [{ exposure: 1, scale: null, bg: [] }], options: { ...DEFAULT_COMBINE_OPTIONS, ...o }, with: [] });

/** The joined series as plotted is the column as saved, value for value, and so are the error bars. */
async function same(o: Partial<CombineOptions>): Promise<{ title: string; y: number[] }> {
  const r = await computeCombine(params(o), [input]);
  const c = r.curves[0];
  const plot = combinePlot(c.curve, c.yTitle, "x", "");
  const joined = plot.payload.data[plot.payload.data.length - 1] as (number | null)[];
  const plotted = joined.filter((v): v is number => v != null);
  expect(plotted).toEqual(r.data.values.map((row) => row[0]));
  const bars = [...plot.errorBars.values()][0].filter((v): v is number => v != null);
  expect(bars).toEqual(r.data.values.map((row) => row[1]));
  return { title: c.yTitle, y: plotted };
}

describe("the plot and the saved worksheet are the same numbers", () => {
  it("as combined", async () => {
    const r = await same({});
    expect(r.y).toEqual([1000, 400, 100]);
    expect(r.title).toBe("Intensity (cps)");
  });
  it("divided by the direct beam, titled R", async () => {
    const r = await same({ divideBy: 1000 });
    expect(r.y).toEqual([1, 0.4, 0.1]);
    expect(r.title).toBe("R");
  });
  it("normalised", async () => {
    expect((await same({ normalize: true })).title).toBe("Intensity (normalised)");
  });
  it("with a footprint that is complete", async () => {
    await same({ footprint: true, xMode: "two_theta", beamWidth: 0.1, sampleLength: 10 });
  });
  it("the scans drawn with the joined curve are divided too", async () => {
    const r = await computeCombine(params({ divideBy: 100 }), [input]);
    expect(r.curves[0].curve.scanCurves[1].y).toEqual([4, 1]);
  });
});

describe("units", () => {
  it("brings kcps to counts per second before the error bars are made, and saves counts/s", async () => {
    const { combineScans } = await import("./api/combineScans");
    const sent = vi.mocked(combineScans);
    sent.mockClear();
    const r = await computeCombine(params({}), [{ ...input, data: { ...input.data, units: ["kcps"] } }]);
    expect(sent.mock.calls[0][0].scans[0]).toMatchObject({ y: [1000, 2000, 3000], yUnit: "rate" });
    expect(r.data.units.slice(0, 2)).toEqual(["counts/s", "counts/s"]);
    expect(r.curves[0].yTitle).toBe("Intensity (counts/s)");
  });
  it("does not divide counts/sec by the count time again", async () => {
    const { combineScans } = await import("./api/combineScans");
    const sent = vi.mocked(combineScans);
    sent.mockClear();
    await computeCombine({ ...params({}), specs: [{ exposure: 10, scale: null, bg: [] }] }, [{ ...input, data: { ...input.data, units: ["counts/sec"] } }]);
    expect(sent.mock.calls[0][0].scans[0]).toMatchObject({ y: [1, 2, 3], yUnit: "rate", exposure: 10 });
  });
  it("keeps the unit of reduced data: reflectivity is not relabelled counts/s", async () => {
    const reduced = { ...input, data: { ...input.data, values: [[1, 0.1], [0.4, 0.05], [0.1, 0.01]], labels: ["R", "dR"], units: ["", ""] }, errorRoles: [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }] };
    const r = await computeCombine({ ...params({}), channels: ["R"], specs: [{ exposure: null, scale: null, bg: [] }] }, [reduced]);
    expect(r.data.units.slice(0, 2)).toEqual(["", ""]);
    expect(r.curves[0].yTitle).toBe("R");
  });
  it("refuses counts whose attenuator factors no longer fit the rows", async () => {
    const off = { ...input, data: { ...input.data, metadata: { attenuation_factors: [1, 100] } } };
    await expect(computeCombine(params({}), [off])).rejects.toThrow(/attenuator factors/);
  });
});
