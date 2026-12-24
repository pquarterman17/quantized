import { describe, expect, it } from "vitest";

import { buildParams, looksLikeBackground, type Row } from "../components/workshops/combinescans/combineModel";
import { seamSummary } from "../components/workshops/combinescans/combinePlot";
import type { CombineCurve } from "./api/combineScans";
import { DEFAULT_COMBINE_OPTIONS, combineParamsOf, commonColumns, fileAttenuation, fileExposure, footprintMissing, footprintReady, readColumn, wireOptions } from "./transformCombine";
import type { DataStruct } from "./types";

const row = (id: string, over: Partial<Row> = {}): Row => ({ id, name: `${id}.xrdml`, role: "scan", exposure: "", scale: "", fit: true, bg: "none", ...over });

describe("count time and attenuation from the file's metadata", () => {
  it("reads a count time, a step time, or a per-point list; never invents one", () => {
    expect(fileExposure({ counting_time: 5 }, 3)).toBe(5);
    expect(fileExposure({ time_per_step: 0.5 }, 3)).toBe(0.5);
    expect(fileExposure({ counting_times: [1, 2, 3] }, 3)).toEqual([1, 2, 3]);
    expect(fileExposure({ counting_times: [1, 2] }, 3)).toBeNull();
    expect(fileExposure({ counting_time: Number.NaN }, 3)).toBeNull();
    expect(fileExposure({}, 3)).toBeNull();
  });
  it("keeps attenuator factors only when there is one per point", () => {
    expect(fileAttenuation({ attenuation_factors: [1, 100] }, 2, [0, 1])).toEqual([1, 100]);
    expect(fileAttenuation({ attenuation_factors: [1, 100, null] }, 3, [1])).toEqual([100]);
    expect(fileAttenuation({}, 3, [0, 1, 2])).toBe(1);
    // A list that no longer fits the rows is unknown, not "no attenuator": the error bars would be too small.
    expect(fileAttenuation({ attenuation_factors: [1, 100] }, 3, [0, 1])).toBeNull();
    expect(fileAttenuation({ attenuation_factors: [1, 0] }, 2, [0, 1])).toBeNull();
    // Blank is a point added by hand: its value was typed in, with no attenuator factor in it.
    expect(fileAttenuation({ attenuation_factors: [100, null] }, 2, [0, 1])).toEqual([100, 1]);
  });
  it("tells counts from rates by the unit", () => {
    const read = (unit: string, measured = false, typed = false, known = true) =>
      readColumn({ name: "a", data: { time: [1], values: [[1]], labels: ["Intensity"], units: [unit], metadata: {} } }, 0, measured, { typed, known });
    for (const u of ["counts/s", "cps", "counts/sec", "s^-1", "Hz"]) expect(read(u)).toEqual({ yUnit: "rate", factor: 1, out: "counts/s" });
    expect(read("kcps")).toEqual({ yUnit: "rate", factor: 1000, out: "counts/s" });
    expect(read("counts/min").factor).toBeCloseTo(1 / 60, 12);
    expect(read("counts")).toEqual({ yUnit: "counts", factor: 1, out: "counts/s" });
    expect(read("")).toEqual({ yUnit: "counts", factor: 1, out: "counts/s" });
    // Reflectivity with its own errors stays as it is; without them its error cannot be made from counts.
    expect(read("R", true)).toEqual({ yUnit: "rate", factor: 1, out: "R" });
    expect(() => read("R")).toThrow(/error column/);
    expect(read("arb. units", true)).toEqual({ yUnit: "rate", factor: 1, out: "arb. units" });
    expect(read("arb. units").note).toMatch(/read as counts/);
  });
});

describe("window rows to the recorded step", () => {
  it("puts the first scan first, the other scans next and the backgrounds last, with bg indexes into the backgrounds", () => {
    const rows = [row("bg1", { role: "background" }), row("a", { bg: "bg2", exposure: "2" }), row("b", { bg: "all", scale: "0.98", fit: false }), row("bg2", { role: "background" })];
    const { params, primaryId } = buildParams(rows, DEFAULT_COMBINE_OPTIONS, [])!;
    expect(primaryId).toBe("a");
    expect(params.with.map((r) => r.id)).toEqual(["b", "bg1", "bg2"]);
    expect(params.nScans).toBe(2);
    expect(params.specs.map((s) => s.bg)).toEqual([[1], [0, 1], [], []]);
    expect(params.specs[0].exposure).toBe(2);
    expect(params.specs[1].scale).toBe(0.98);
  });
  it("refuses a step with no scan", () => {
    expect(buildParams([row("bg", { role: "background" })], DEFAULT_COMBINE_OPTIONS, [])).toBeNull();
  });
  it("round-trips through the validator and rejects a broken recipe", () => {
    const { params } = buildParams([row("a"), row("bg", { role: "background" })], DEFAULT_COMBINE_OPTIONS, ["++", "--"])!;
    expect(combineParamsOf(JSON.parse(JSON.stringify(params)) as Record<string, unknown>)).toEqual(params);
    expect(() => combineParamsOf({ ...params, specs: [] } as unknown as Record<string, unknown>)).toThrow(/one entry per input/);
    expect(() => combineParamsOf({ ...params, nScans: 0 } as unknown as Record<string, unknown>)).toThrow(/nScans/);
  });
  it("only suggests backgrounds by name", () => {
    expect(looksLikeBackground("blank_run.xrdml")).toBe(true);
    expect(looksLikeBackground("xrr_low.xrdml")).toBe(false);
  });
});

describe("seam summary", () => {
  const curve = (factor: number | null, ratio: number): CombineCurve => ({
    x: [], y: [], err: [], source: [], nPooled: [], dx: [], scans: [], order: [], reference: "a", notes: [], nNegative: 0, nOutsideBackground: 0, plateau: null, scanCurves: [],
    seams: [{ between: ["a", "b"], nPairs: 5, nSlopeDropped: 0, factor, err: 0.01, seam: [[1, ratio], [2, ratio], [3, ratio]] }],
  });
  it("flags a bad stitch and a missing overlap, passes a clean one", () => {
    expect(seamSummary(curve(1, 1.001))[0].flag).toBe(false);
    expect(seamSummary(curve(1, 1.2))[0].flag).toBe(true);
    expect(seamSummary(curve(null, 1))[0].text).toMatch(/scale left at 1/);
  });
});

describe("footprint is applied only when complete", () => {
  const base = { ...DEFAULT_COMBINE_OPTIONS, footprint: true };
  it("starts with empty geometry and names what is missing", () => {
    expect(DEFAULT_COMBINE_OPTIONS.beamWidth).toBe(0);
    expect(DEFAULT_COMBINE_OPTIONS.sampleLength).toBe(0);
    expect(footprintReady(base)).toBe(false);
    expect(footprintMissing(base)).toMatch(/what x is/);
    expect(footprintMissing({ ...base, xMode: "two_theta" })).toMatch(/beam width and the sample length/);
    expect(footprintMissing({ ...base, xMode: "q", beamWidth: 0.1, sampleLength: 10 })).toMatch(/wavelength/);
  });
  it("sends footprint off until both lengths and x are given", () => {
    expect(wireOptions({ ...base, xMode: "two_theta", beamWidth: 0.1 }).footprint).toBe(false);
    expect(wireOptions({ ...base, xMode: "two_theta", beamWidth: 0.1, sampleLength: 10 }).footprint).toBe(true);
  });
});

describe("curves a set of scans share", () => {
  const ds = (labels: string[]): { name: string; data: DataStruct } => ({ name: "s", data: { time: [1], values: [labels.map(() => 1)], labels, units: labels.map(() => ""), metadata: {} } });
  it("lists the columns every scan has, never mixing", () => {
    expect(commonColumns([ds(["++", "--"]), ds(["--", "++", "extra"])])).toEqual(["++", "--"]);
    expect(commonColumns([ds(["++", "--"]), ds(["++"])])).toEqual(["++"]);
  });
});
