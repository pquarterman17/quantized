// One window rule for the wizard's model fit (./peakFitWindowRule).

import { describe, expect, it } from "vitest";

import { fitsWindowsOnly, seedLimits, windowData, windowIndices } from "./peakFitWindowRule";

describe("seedLimits", () => {
  it("is lib/peakFitReview's fitWindows: +-3 FWHM, cut at the midpoint to the neighbour; a width of 6 FWHM", () => {
    const l = seedLimits([{ center: 10, fwhm: 0.5 }, { center: 4, fwhm: 1 }, { center: 11, fwhm: 1 }]);
    expect(l.map((r) => r.centre[0])).toEqual([8.5, 1, 10.5]);
    expect(l.map((r) => r.centre[1])).toEqual([10.5, 7, 14]);
    expect(l.map((r) => r.widthMax)).toEqual([3, 6, 6]);
  });
});

describe("fitsWindowsOnly", () => {
  it("trims the data only when the trace is known to hold structure the model does not", () => {
    expect(fitsWindowsOnly(0, false)).toBe(false); // every found peak fitted: every point in range counts
    expect(fitsWindowsOnly(3, false)).toBe(true);
    expect(fitsWindowsOnly(0, true)).toBe(true);
  });
});

describe("windowData", () => {
  const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const y = x.map((v) => v * 10);
  it("keeps only the points inside a fitted peak's window, y and y_err aligned", () => {
    const fitted = [{ center: 2, fwhm: 0.5 }, { center: 8, fwhm: 0.5 }]; // 2 +- 1.5, 8 +- 1.5
    expect(windowIndices(x, fitted)).toEqual([1, 2, 3, 7, 8, 9]);
    const big = Array.from({ length: 200 }, (_, i) => i * 0.05); // 0 .. 9.95
    expect(windowData(x, y, null, fitted).x).toBe(x); // too few points inside to fit: untouched
    const d = windowData(big, big.map((v) => v * 10), big.map((v) => v + 100), fitted);
    expect(d.x.every((v) => (Math.abs(v - 2) <= 1.5 || Math.abs(v - 8) <= 1.5))).toBe(true);
    expect(d.x.length).toBeLessThan(big.length);
    expect(d.y).toEqual(d.x.map((v) => v * 10));
    expect(d.yErr).toEqual(d.x.map((v) => v + 100));
  });
  it("leaves the data alone without fitted peaks", () => {
    expect(windowData(x, y, null, []).x).toBe(x);
  });
});
