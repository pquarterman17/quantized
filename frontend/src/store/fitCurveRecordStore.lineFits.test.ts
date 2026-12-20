// The robust / quantile fits, the ODR and York lines and the Quick Fit gadget reopen named and smooth from their record
// (lib/fitCurveRecordInputs.ts), exactly as the ODE / convolution / global fits do: only when the curve's rows are the
// record's rows, and a Quick Fit curve keeps the plain look it was saved with.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitBands } from "../lib/api/fitStats";
import { readFitCurveRecord } from "../lib/fitCurveRecord";
import { lineFitRecordInput, polynomialFitRecordInput, quickFitRecordInput, robustLossRecordInput } from "../lib/fitCurveRecordInputs";
import type { Dataset, FitOverlay } from "../lib/types";
import { holdFitRecord } from "../lib/unlistedFitRecords";
import { publishFitCurveRecord, restoreRecordedCurve } from "./fitCurveRecordStore";
import { useApp } from "./useApp";

vi.mock("../lib/api/fitStats", () => ({ fitBands: vi.fn() }));

const xs = Array.from({ length: 12 }, (_, i) => i);
const line = (x: number): number => 2 + 0.5 * x;
const ds: Dataset = { id: "d1", name: "line.csv", data: { time: xs, values: xs.map((x) => [line(x)]), labels: ["y"], units: [""], metadata: {} } };
const overlay = (extra: Partial<FitOverlay> = {}, y: (number | null)[] = xs.map(line)): FitOverlay =>
  ({ datasetId: "d1", binding: { yKey: 0, xKey: null }, y, curveFit: true, ...extra });

beforeEach(() => {
  vi.mocked(fitBands).mockReset().mockImplementation(async (req) => ({ yFit: (req.x as number[]).map(line) }) as never);
  useApp.setState({ datasets: [ds], analysisResults: [] });
});

describe("single-curve fit records", () => {
  it("an ODR / York line is recorded as the library Linear model and reopens named and smooth", async () => {
    const o = overlay();
    publishFitCurveRecord(lineFitRecordInput(ds, o, "York", { slope: 0.5, intercept: 2, slopeErr: 0.01, interceptErr: 0.05 })!);
    const rec = readFitCurveRecord(useApp.getState().analysisResults, "d1", 0);
    expect(rec?.recipe).toEqual({ kind: "model", model: "Linear", params: [0.5, 2] });
    const got = await restoreRecordedCurve(o, ds);
    expect(got?.name).toBe("fit: York line");
    expect(got?.dense?.x.length).toBeGreaterThan(xs.length);
    expect(useApp.getState().analysisResults[0]!.tables?.[0]?.rows).toEqual([["Slope", 0.5, 0.01], ["Intercept", 2, 0.05]]);
  });

  it("a robust loss fit records its model and parameters; bisquare and quantile record the polynomial as an equation", async () => {
    const loss = robustLossRecordInput(ds, overlay(), { params: [2, 0.5], paramNames: ["a", "b"], errors: [0.1, null], yFit: [], residuals: [], robustWeights: [], outliers: [], nPoints: 12 }, "soft_l1", "Linear");
    expect(loss?.recipe).toEqual({ kind: "model", model: "Linear", params: [2, 0.5] });
    expect(loss?.label).toBe("Robust soft_l1 Linear");
    const quant = polynomialFitRecordInput(ds, overlay(), { coefficients: [2, 0.5], errors: [null, null] }, 0.25);
    expect(quant?.recipe).toEqual({ kind: "model", equation: "c0 + c1*x", params: [2, 0.5] });
    expect(quant?.label).toBe("Quantile τ=0.25");
    expect(polynomialFitRecordInput(ds, overlay(), { coefficients: [2, 0.5, 0.1], errors: [] })?.recipe).toMatchObject({ equation: "c0 + c1*x + c2*x^2" });
    publishFitCurveRecord(quant!);
    expect((await restoreRecordedCurve(overlay(), ds))?.name).toBe("fit: Quantile τ=0.25");
  });

  it("Quick Fit: a curve that is not marked curveFit keeps its plain look and is still named and smoothed", async () => {
    const plain = overlay({ curveFit: undefined }, xs.map((x) => (x >= 3 && x <= 8 ? line(x) : null)));
    delete (plain as { curveFit?: unknown }).curveFit;
    holdFitRecord(quickFitRecordInput(ds, plain, "Linear", { params: [2, 0.5], paramNames: ["a", "b"], errors: [0.1, 0.02] })!);
    const got = await restoreRecordedCurve(plain, ds);
    expect(got?.name).toBe("fit: Quick Fit Linear");
    expect(got?.curveFit).toBeUndefined();
    expect(got?.dense?.x.length).toBeGreaterThan(6);
  });

  it("never names a curve whose rows are not the record's", async () => {
    publishFitCurveRecord(lineFitRecordInput(ds, overlay(), "ODR", { slope: 0.5, intercept: 2, slopeErr: null, interceptErr: null })!);
    expect(await restoreRecordedCurve(overlay({}, xs.map((x) => line(x) + 0.3)), ds)).toBeNull();
  });

  it("writes nothing for a fit without finite parameters", () => {
    expect(lineFitRecordInput(ds, overlay(), "ODR", { slope: Number.NaN, intercept: 2, slopeErr: null, interceptErr: null })).toBeNull();
    expect(quickFitRecordInput(ds, overlay(), "Linear", { params: [1, null] })).toBeNull();
    expect(polynomialFitRecordInput(ds, overlay(), { coefficients: [], errors: [] })).toBeNull();
  });
});
