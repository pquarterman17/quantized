// Combine scans carries each point's x resolution (dQ) into the worksheet it saves.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { combineScans, type CombineWireScan } from "./api/combineScans";
import { computeCombine, DEFAULT_COMBINE_OPTIONS, type CombineInput, type CombineParams } from "./transformCombine";

vi.mock("./api/combineScans", () => ({ combineScans: vi.fn() }));

const scan = (name: string, withDq: boolean, footprint = false): CombineInput => ({
  name,
  data: {
    time: [0.1, 0.2],
    values: [[1, 0.1, 0.001], [0.5, 0.05, 0.002]],
    labels: ["R", "dR", "dQ"], units: ["", "", "Å⁻¹"],
    metadata: { x_column_unit: "Å⁻¹", ...(footprint ? { footprint_corrected: true } : {}) },
  } as unknown as CombineInput["data"],
  errorRoles: [
    { channel: 1, target: 0, axis: "y", side: "both" },
    ...(withDq ? [{ channel: 2, target: -1, axis: "x" as const, side: "both" as const }] : []),
  ],
});
const params: CombineParams = { op: "combine", channels: ["R"], nScans: 2, specs: [{ exposure: null, scale: null, bg: [] }, { exposure: null, scale: null, bg: [] }], options: { ...DEFAULT_COMBINE_OPTIONS, xMode: "q" }, with: [{ id: "b", name: "b" }] };

let sent: CombineWireScan[] = [];
beforeEach(() => {
  vi.mocked(combineScans).mockImplementation(async (req) => {
    sent = req.scans;
    const dx = req.scans[0].x.map((_, i) => (req.scans.every((s) => s.dx) ? req.scans[0].dx![i] : null));
    return { curves: { "": { x: req.scans[0].x, y: req.scans[0].y, err: req.scans[0].err!, source: [0, 0], nPooled: [2, 2], dx, scans: [], scanCurves: [], seams: [], notes: [], reference: "a" } } } as unknown as Awaited<ReturnType<typeof combineScans>>;
  });
});

describe("the x resolution of combined scans", () => {
  it("is sent with each scan and saved as the last column, bound as the x error", async () => {
    const out = await computeCombine(params, [scan("a", true), scan("b", true)]);
    expect(sent.map((s) => s.dx)).toEqual([[0.001, 0.002], [0.001, 0.002]]);
    expect(out.data.labels).toEqual(["R", "R error", "Source scan", "Points pooled", "dQ"]);
    expect(out.data.values.map((v) => v[4])).toEqual([0.001, 0.002]);
    expect(out.data.units[4]).toBe("Å⁻¹");
    expect(out.datasetPatch.errorRoles).toContainEqual({ channel: 4, target: -1, axis: "x", side: "both" });
  });

  it("is left out, and said so, when not every point has one", async () => {
    const out = await computeCombine(params, [scan("a", true), scan("b", false)]);
    expect(out.data.labels).not.toContain("dQ");
    expect(out.warnings.map((w) => w.text)).toContain("The x resolution is left out: not every point has one.");
  });

  it("tells the engine a footprint was already corrected", async () => {
    await computeCombine(params, [scan("a", true, true), scan("b", true)]);
    expect(sent.map((s) => s.footprintDone ?? false)).toEqual([true, false]);
  });
});
