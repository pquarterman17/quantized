// A saved ODE / convolution / global fit reopens named, with its parameters and a smooth curve
// (lib/fitCurveRecord.ts + store/fitCurveRecordStore.ts); a curve the record does not belong to is never named by it.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { odeGrid } from "../lib/api/fitModels";
import { sanitizeAnalysisResults } from "../lib/analysisResult";
import { curveDigest, fitCurveResultId, readFitCurveRecord } from "../lib/fitCurveRecord";
import type { Dataset, FitOverlay } from "../lib/types";
import { publishFitCurveRecord, restoreRecordedCurve } from "./fitCurveRecordStore";
import { useApp } from "./useApp";

vi.mock("../lib/api/fitModels", () => ({ odeGrid: vi.fn(), convolutionGrid: vi.fn() }));

const K = 0.7;
const decay = (t: number): number => 5 * Math.exp(-K * t);
const xs = [0, 1, 2, 3, 4, 5];
const ds: Dataset = {
  id: "d1", name: "decay.csv",
  data: { time: xs, values: xs.map((t) => [decay(t)]), labels: ["y"], units: [""], metadata: {} },
};
const overlay = (y: (number | null)[] = xs.map(decay)): FitOverlay => ({ datasetId: "d1", binding: { yKey: 0, xKey: null }, y, curveFit: true });

function publish(): void {
  publishFitCurveRecord({
    dataset: ds, yKey: 0, xKey: null, label: "ODE first_order", rows: overlay().y,
    recipe: { kind: "ode", model: "first_order", observe: null, params: [5, K] },
    parameters: [{ name: "A0", value: 5, error: 0.01 }, { name: "k", value: K, error: 0.002 }],
  });
}

beforeEach(() => {
  vi.mocked(odeGrid).mockReset().mockImplementation(async (req) => ({ yFit: req.grid.map(decay) }));
  useApp.setState({ datasets: [ds], analysisResults: [] });
});

describe("fit-curve record", () => {
  it("lists the fitted parameters as a table and scalars", () => {
    publish();
    const r = useApp.getState().analysisResults[0]!;
    expect(r.id).toBe(fitCurveResultId("d1", 0));
    expect(r.scalarValues).toEqual({ A0: 5, k: K });
    expect(r.tables?.[0]?.rows).toEqual([["A0", 5, 0.01], ["k", K, 0.002]]);
  });

  it("a re-fit replaces the record instead of stacking one", () => {
    publish();
    publish();
    expect(useApp.getState().analysisResults).toHaveLength(1);
  });

  it("survives the project file's sanitizer", () => {
    publish();
    const [back] = sanitizeAnalysisResults(JSON.parse(JSON.stringify(useApp.getState().analysisResults)));
    expect(readFitCurveRecord([back!], "d1", 0)?.recipe).toEqual({ kind: "ode", model: "first_order", observe: null, params: [5, K] });
  });

  it("names the saved rows and draws them smooth from the recorded solver", async () => {
    publish();
    const got = await restoreRecordedCurve(overlay(), ds);
    expect(got?.name).toBe("fit: ODE first_order");
    expect(got?.dense?.x.length).toBeGreaterThan(xs.length);
    expect(odeGrid).toHaveBeenCalledOnce();
  });

  it("never describes rows it does not belong to", async () => {
    publish();
    expect(await restoreRecordedCurve(overlay(xs.map((t) => decay(t) * 1.1)), ds)).toBeNull();
    expect(curveDigest([1, null])).not.toBe(curveDigest([1, 2]));
  });

  it("keeps the rows (still named) when the solver disagrees with them", async () => {
    publish();
    vi.mocked(odeGrid).mockImplementation(async (req) => ({ yFit: req.grid.map((t) => decay(t) + 0.5) }));
    const got = await restoreRecordedCurve(overlay(), ds);
    expect(got?.name).toBe("fit: ODE first_order");
    expect(got?.dense).toBeUndefined();
  });

  it("reads a damaged record as no record", () => {
    publish();
    const bad = useApp.getState().analysisResults.map((r) => ({ ...r, parameters: { ...r.parameters, curve: { kind: "ode", model: "x", params: ["a"] } } }));
    expect(readFitCurveRecord(bad, "d1", 0)).toBeNull();
  });
});
