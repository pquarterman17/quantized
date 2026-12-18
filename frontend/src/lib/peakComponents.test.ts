import { describe, expect, it } from "vitest";

import { fitParts } from "./fitPartsOverlay";
import { compositeCurve, COMPOSITE_MODELS } from "./peakComposite";
import { peakComponents, peakParts } from "./peakComponents";

const X = [8, 9, 10, 10.5, 12, 13.5, 15, 16];
const RANGE = { lo: 9, hi: 15 };
const BG = [1, 0.5, -0.02];
const peaks = [
  { center: 10, fwhm: 1.2, height: 5, eta: 0.3 },
  { center: 13.5, fwhm: 2, height: 3, eta: 0.8 },
  { center: 12, fwhm: 0.7, height: 1.5, eta: 0.5 },
];

describe("peakComponents", () => {
  it.each(COMPOSITE_MODELS)("%s: the peaks plus the baseline are the composite curve to 1e-9", (model) => {
    const c = peakComponents(model, peaks, BG, X, RANGE);
    const whole = compositeCurve(model, peaks, BG, X, RANGE);
    X.forEach((_x, i) => {
      if (whole[i] === null) {
        expect(c.baseline[i]).toBeNull();
        c.peaks.forEach((p) => expect(p[i]).toBeNull());
        return;
      }
      const sum = c.peaks.reduce((s, p) => s + p[i]!, 0) + c.baseline[i]!;
      expect(Math.abs(sum - whole[i]!)).toBeLessThan(1e-9);
    });
    expect(whole[0]).toBeNull(); // outside the fitted span
  });

  it("draws each peak on the baseline, then the baseline; one legend row for the peaks", () => {
    const c = peakComponents("Lorentzian", peaks, BG, X, RANGE);
    const parts = peakParts(c, (i) => i !== 2);
    expect(parts.map((p) => p.label)).toEqual(["peak 1", "peak 2", "peak 3", "fit baseline"]);
    expect(parts.map((p) => p.legend)).toEqual(["peak components", "", "", "fit baseline"]);
    expect(parts[3]!.base).toBe(true);
    expect(parts[0]!.y[1]).toBeCloseTo(c.peaks[0]![1]! + c.baseline[1]!, 12);
    expect(parts.every((p) => p.y[2] === null)).toBe(true); // a dropped row
  });
});

describe("fitParts", () => {
  const parts = [{ label: "peak 1", y: [1, 2, 3], legend: "peak components" }, { label: "b", y: [1, 1, 1], legend: "fit baseline", base: true as const }];
  it("places its series after the fit curve and its edges", () => {
    const out = fitParts(parts, 3, 2);
    expect(out.series.map((s) => s.part)).toEqual([{ back: 3 }, { back: 4, base: true }]);
    expect(out.series.every((s) => s.overlay)).toBe(true);
  });
  it("truncates a longer column, drops all on a shorter one or a decimated payload", () => {
    expect(fitParts(parts, 2, 0).data).toEqual([[1, 2], [1, 1]]);
    expect(fitParts(parts, 4, 0).data).toEqual([]);
    expect(fitParts(parts, 3, 0, true).series).toEqual([]);
  });
});
