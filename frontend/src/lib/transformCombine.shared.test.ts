// One scale per scan for all cross sections: what the request says, and what the worksheet records.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { combineScans, type CombineCurve, type CombineWireScan } from "./api/combineScans";
import { combineLabel, combineParamsOf, computeCombine, DEFAULT_COMBINE_OPTIONS, type CombineParams } from "./transformCombine";
import { crossSections, withSharedScale } from "../components/workshops/combinescans/combineModel";
import type { Dataset } from "./types";

vi.mock("./api/combineScans", () => ({ combineScans: vi.fn() }));

const NOTE = "s2: one scale for all cross sections, fitted on R++ and R--.";
const curve = (): CombineCurve => ({
  x: [1, 2], y: [1, 1], err: [0.1, 0.1], source: [0, 1], nPooled: [1, 1], dx: [null, null], order: [0, 1], reference: "s1",
  scans: [{ name: "s1", n: 2, scale: 1, scaleErr: 0, scaleSource: "reference", nOutsideBackground: 0, nOneSided: 0, nNegative: 0 },
    { name: "s2", n: 2, scale: 4, scaleErr: 0.1, scaleSource: "fitted", nOutsideBackground: 0, nOneSided: 0, nNegative: 0 }],
  seams: [{ between: ["s1", "s2"], nPairs: 8, nSlopeDropped: 0, factor: 4, err: 0.1, seam: [], fittedOn: ["R++", "R--"] }],
  notes: [NOTE], nNegative: 0, nOutsideBackground: 0, scanCurves: [], plateau: null,
});

const input = (name: string) => ({ name, data: { time: [1, 2], values: [[4, 3], [2, 1]], labels: ["R++", "R--"], units: ["counts", "counts"], metadata: { counting_time: 1 } } });
const params = (sharedScale?: boolean): CombineParams => ({
  op: "combine", channels: ["R++", "R--"], nScans: 2, specs: [{ exposure: null, scale: null, bg: [] }, { exposure: null, scale: null, bg: [] }],
  unitsConverted: true, options: { ...DEFAULT_COMBINE_OPTIONS, ...(sharedScale === undefined ? {} : { sharedScale }) }, with: [{ id: "b", name: "s2" }],
});

beforeEach(() => {
  vi.mocked(combineScans).mockReset().mockImplementation(async (body) => ({ curves: Object.fromEntries(body.scans.map((s: CombineWireScan) => [s.curve ?? "", curve()])) }));
});

describe("one scale for all cross sections", () => {
  it("sends every cross section in one request, each saying its scan, and records it", async () => {
    const out = await computeCombine(params(true), [input("s1"), input("s2")]);
    expect(combineScans).toHaveBeenCalledTimes(1);
    const body = vi.mocked(combineScans).mock.calls[0][0];
    expect(body.options.sharedScale).toBe(true);
    expect(body.scans.map((s) => [s.curve, s.scan])).toEqual([["R++", 0], ["R++", 1], ["R--", 0], ["R--", 1]]);
    expect(out.data.metadata.combine_scans).toMatchObject({ sharedScale: true, fittedOn: [["R++", "R--"]] });
    expect(out.warnings.map((w) => w.text)).toEqual([NOTE]);
    expect(combineLabel(params(true), "s1")).toContain("one scale for all cross sections");
    expect(combineParamsOf(params(true) as never).options.sharedScale).toBe(true);
  });

  it("without the flag (an older recorded step) each cross section is fitted on its own, as before", async () => {
    await computeCombine(params(), [input("s1"), input("s2")]);
    expect(combineScans).toHaveBeenCalledTimes(2);
    for (const [body] of vi.mocked(combineScans).mock.calls) {
      expect("sharedScale" in body.options).toBe(false);
      expect(body.scans.some((s) => s.scan !== undefined || s.curve !== undefined)).toBe(false);
    }
  });

  it("is on by itself only for cross sections of one measurement", () => {
    const d = (metadata: Record<string, unknown>) => ({ data: { metadata } }) as unknown as Dataset;
    expect(crossSections(d({}), ["R++", "R--"])).toBe(true);
    expect(crossSections(d({}), ["Rpp", "Rmm", "R+-"])).toBe(true);
    expect(crossSections(d({}), ["det 1", "det 2"])).toBe(false);
    expect(crossSections(d({ polarization: "++" }), ["R", "monitor"])).toBe(false);
    expect(withSharedScale(DEFAULT_COMBINE_OPTIONS, d({}), ["R++", "R--"]).sharedScale).toBe(true);
    expect(withSharedScale({ ...DEFAULT_COMBINE_OPTIONS, sharedScale: false }, d({}), ["R++", "R--"]).sharedScale).toBe(false);
    expect(withSharedScale(DEFAULT_COMBINE_OPTIONS, d({}), ["det 1", "det 2"]).sharedScale).toBe(false);
    expect("sharedScale" in withSharedScale(DEFAULT_COMBINE_OPTIONS, d({}), ["R++"])).toBe(false);
  });
});

it("records every scan of the chain, also one the first cross section has no points in", async () => {
  const chain = [{ scan: 0, name: "s1", scale: 1, scaleErr: 0, scaleSource: "reference" as const }, { scan: 1, name: "s2", scale: 4, scaleErr: 0.1, scaleSource: "fitted" as const }];
  const short = { ...curve(), order: [1], scans: curve().scans.slice(1), reference: "s1", allScans: chain };
  vi.mocked(combineScans).mockResolvedValue({ curves: { "R++": short, "R--": { ...curve(), allScans: chain } } });
  const out = await computeCombine(params(true), [input("s1"), input("s2")]);
  expect(out.data.metadata.combine_scans).toMatchObject({ reference: "s1", scans: [{ name: "s1", scale: 1 }, { name: "s2", scale: 4 }] });
});
