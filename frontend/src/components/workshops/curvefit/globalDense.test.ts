import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitBands } from "../../../lib/api/fitStats";
import type { DataStruct, FitOverlay } from "../../../lib/types";
import { denseGlobalOverlays } from "./globalDense";

vi.mock("../../../lib/api/fitStats", () => ({ fitBands: vi.fn() }));

const X = Array.from({ length: 20 }, (_v, i) => 1 + i);
const data = (): DataStruct => ({ time: X, values: X.map((x) => [x, x]), labels: ["a", "b"], units: ["", ""], metadata: {} });
const line = (p: number[]) => (x: number) => p[0]! * x + p[1]!;
const fit = { paramNames: ["m", "b"], params: [[2, 1], [3, 0.5]] };
const overlay = (k: number): FitOverlay => ({ datasetId: `d${k}`, binding: { yKey: 0, xKey: null }, y: X.map(line(fit.params[k]!)), curveFit: true });

beforeEach(() => {
  vi.mocked(fitBands).mockReset();
  vi.mocked(fitBands).mockImplementation(async (req) => ({ yFit: req.x.map(line(req.params)) } as never));
});

describe("denseGlobalOverlays", () => {
  it("gives each series a grid from its OWN fitted parameters, evaluated by the backend", async () => {
    const out = await denseGlobalOverlays([overlay(0), overlay(1)], [data(), data()], [{ name: "Linear", paramNames: ["m", "b"], p0: [], lb: [], ub: [] }, { name: "Linear", paramNames: ["m", "b"], p0: [], lb: [], ub: [] }], fit);
    expect(fitBands).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fitBands).mock.calls.map(([r]) => r.params)).toEqual([[2, 1], [3, 0.5]]);
    out.forEach((o, k) => {
      expect(o.dense!.x.length).toBeGreaterThan(800);
      o.dense!.y.forEach((v, i) => expect(v).toBeCloseTo(line(fit.params[k]!)(o.dense!.x[i]!), 9));
    });
  });
  it("keeps the rows of a series whose model is unknown or whose parameters are not finite", async () => {
    const out = await denseGlobalOverlays([overlay(0), overlay(1)], [data(), data()], [{ name: "Linear", paramNames: ["m", "zz"], p0: [], lb: [], ub: [] }], { ...fit });
    expect(out.every((o) => o.dense === undefined)).toBe(true);
  });
});
