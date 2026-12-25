import { describe, expect, it, vi } from "vitest";

import { fitBands } from "./api/fitStats";
import { polynomialFitRecordInput } from "./fitCurveRecordInputs";
import { withDenseModel } from "./fitDenseModel";
import { polynomialEquation } from "./polyEval";
import type { Dataset, FitOverlay } from "./types";

vi.mock("./api/fitStats", () => ({ fitBands: vi.fn() }));

// (u^3) on x = 2000..2010 with u = (x - 2005) / 5: its powers-of-x coefficients, stored as doubles, cannot rebuild it.
const x = Array.from({ length: 11 }, (_, i) => 1.7e9 + i);
const yFit = x.map((v) => ((v - 1.700000005e9) / 5) ** 3);
const coefficients = [-(340000001 ** 3), 3 * 340000001 ** 2 / 5, -3 * 340000001 / 25, 1 / 125];
const fit = { coefficients, yFit, xCenter: 1.700000005e9, xScale: 5, coeffsScaled: [0, 0, 0, 1] };

describe("polynomialEquation", () => {
  it("is in powers of x when those rebuild the fit, lowest power first", () => {
    expect(polynomialEquation([1, 2], { coefficients: [1, 2], yFit: [3, 5] })).toEqual({ equation: "c0 + c1*x", params: [1, 2] });
    expect(polynomialEquation([], { coefficients: [5] })).toEqual({ equation: "c0", params: [5] });
  });
  it("is in the centred, scaled X when powers of x cannot", () => {
    expect(polynomialEquation(x, fit)).toEqual({
      equation: "c0 + c1*((x - (1700000005))/(5)) + c2*((x - (1700000005))/(5))^2 + c3*((x - (1700000005))/(5))^3",
      params: [0, 0, 0, 1],
    });
  });
  it("is nothing for no or non-finite coefficients", () => {
    for (const c of [undefined, [], [1, null], [1, Number.NaN]]) expect(polynomialEquation([], { coefficients: c })).toBeNull();
  });
  it("is the recipe a polynomial fit record saves, while the listed parameters stay powers of x", () => {
    const overlay: FitOverlay = { datasetId: "d", binding: { yKey: 0, xKey: null }, y: yFit };
    const record = polynomialFitRecordInput({ id: "d" } as Dataset, overlay, { coefficients, errors: [] }, undefined, polynomialEquation(x, fit));
    expect(record?.recipe).toMatchObject({ params: [0, 0, 0, 1] });
    expect(record?.parameters.map((p) => p.value)).toEqual(coefficients);
  });
});

describe("withDenseModel", () => {
  const overlay: FitOverlay = { datasetId: "d", binding: { yKey: 0, xKey: null }, y: [1, 2, 3] };
  const model = { model: "Parabola", params: [1, 2, 3] };

  it("keeps the fitted rows when the parameters cannot rebuild them", async () => {
    vi.mocked(fitBands).mockImplementation(async (b) => ({ yFit: (b.x as number[]).map((v) => v + 7) }) as never);
    expect((await withDenseModel(overlay, [1, 2, 3], model)).dense).toBeUndefined();
  });
  it("draws the dense curve when they do", async () => {
    vi.mocked(fitBands).mockImplementation(async (b) => ({ yFit: b.x as number[] }) as never);
    expect((await withDenseModel(overlay, [1, 2, 3], model)).dense?.x.length).toBeGreaterThan(3);
  });
});
