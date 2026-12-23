import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CombineCurve } from "./api/combineScans";

const calls: { y: number[]; name: string }[][] = [];
vi.mock("./api/combineScans", () => ({
  combineScans: vi.fn((body: { scans: { name: string; y: number[] }[] }) => {
    calls.push(body.scans.map((s) => ({ name: s.name, y: s.y })));
    const plus = body.scans[0].y[0] === 1;
    const curve: CombineCurve = {
      x: plus ? [1, 2] : [2, 3], y: plus ? [10, 20] : [200, 300], err: [1, 2], source: [0, 0], nPooled: [1, 1], dx: [null, null],
      scans: [{ name: "a", n: 2, scale: 1, scaleErr: 0, scaleSource: "reference", nOutsideBackground: 0, nOneSided: 0, nNegative: 0 }],
      order: [0], seams: [], reference: "a", notes: [], nNegative: 0, nOutsideBackground: 0, plateau: null, scanCurves: [],
    };
    return Promise.resolve({ curves: { "": curve } });
  }),
}));

import { combinePlot } from "../components/workshops/combinescans/combinePlot";
import { DEFAULT_COMBINE_OPTIONS, computeCombine, type CombineParams } from "./transformCombine";

const params: CombineParams = { op: "combine", channels: ["++", "--"], nScans: 1, specs: [{ exposure: 1, scale: null, bg: [] }], options: DEFAULT_COMBINE_OPTIONS, with: [] };
const input = { name: "a.dat", data: { time: [1, 2], values: [[1, 2], [1, 2]], labels: ["++", "--"], units: ["counts", "counts"], metadata: {} } };

describe("several cross sections", () => {
  beforeEach(() => { calls.length = 0; });
  it("joins each column with its own and never mixes them", async () => {
    const r = await computeCombine(params, [input]);
    expect(calls).toHaveLength(2);
    expect(r.curves.map((c) => c.label)).toEqual(["++", "--"]);
  });
  it("makes one worksheet: ++, -- and their errors, blank where a curve has no point", async () => {
    const r = await computeCombine(params, [input]);
    expect(r.data.labels).toEqual(["++", "++ error", "--", "-- error"]);
    expect(r.data.time).toEqual([1, 2, 3]);
    expect(r.data.values[0]).toEqual([10, 1, Number.NaN, Number.NaN]);
    expect(r.data.values[1]).toEqual([20, 2, 200, 1]);
    expect(r.datasetPatch.errorRoles).toEqual([
      { channel: 1, target: 0, axis: "y", side: "both" },
      { channel: 3, target: 2, axis: "y", side: "both" },
    ]);
  });
  it("names a missing column instead of using another", async () => {
    await expect(computeCombine({ ...params, channels: ["++", "xx"] }, [input])).rejects.toThrow(/no column "xx"/);
  });
  it("plots both curves of a polarised pair, each with its error bars", async () => {
    const r = await computeCombine(params, [input]);
    const [a, b] = r.curves;
    const plot = combinePlot(a.curve, a.yTitle, "x", "", [b], a.label);
    expect(plot.payload.series.map((x) => x.label)).toEqual(["++", "--"]);
    expect(plot.errorBars.size).toBe(2);
    const col = (k: number) => (plot.payload.data[k] as (number | null)[]).filter((v): v is number => v != null);
    expect(col(1)).toEqual(r.data.values.map((row) => row[0]).filter((v) => !Number.isNaN(v)));
    expect(col(2)).toEqual(r.data.values.map((row) => row[2]).filter((v) => !Number.isNaN(v)));
  });
});
