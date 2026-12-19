import { describe, expect, it } from "vitest";

import { compositeCurve, ka2Of, ka2Center, type CompositePeak } from "./peakComposite";
import { peakComponents } from "./peakComponents";
import { withDensePeaks } from "./peakDense";

// Values of calc.peak_multifit._composite_eval with a tied Ka1/Ka2 doublet (Cu: 1.5406 / 1.5444 A, ratio 0.5),
// two peaks [100 @ 28.1, 50 @ 47.5] and background 2 + 0.01 x, at X below.
const X = [20, 28, 28.1, 33.3, 47.5, 60];
const GOLD: Record<string, { peaks: CompositePeak[]; y: number[] }> = {
  Lorentzian: { peaks: [{ center: 28.1, fwhm: 0.2, height: 100 }, { center: 47.5, fwhm: 0.3, height: 50 }], y: [2.2249521937850267, 65.05515001359386, 135.60969508987668, 2.3972857443734887, 67.29143027433781, 2.6123473751096933] },
  Gaussian: { peaks: [{ center: 28.1, fwhm: 0.2, height: 100 }, { center: 47.5, fwhm: 0.3, height: 50 }], y: [2.2, 58.90836734285764, 137.62629933726726, 2.333, 67.9953058283275, 2.6] },
  "Pseudo-Voigt": { peaks: [{ center: 28.1, fwhm: 0.2, height: 100, eta: 0.3 }, { center: 47.5, fwhm: 0.3, height: 50, eta: 0.3 }], y: [2.2074856581355085, 60.752402144078495, 137.02131806305007, 2.3522857233120464, 67.78414316213059, 2.6037042125329077] },
};
const KA = ka2Of({ ka1_a: 1.5406, ka2_a: 1.5444, ka2_ratio: 0.5 });

describe("the doublet composite", () => {
  for (const [model, g] of Object.entries(GOLD)) {
    it(`${model} matches the backend composite`, () => {
      const y = compositeCurve(model, g.peaks, [2, 0.01], X, undefined, KA);
      y.forEach((v, i) => expect(Math.abs((v as number) - g.y[i]!)).toBeLessThan(1e-9 * Math.max(1, g.y[i]!)));
    });
  }
  it("is the plain composite without lines, and ignores unusable ones", () => {
    const g = GOLD.Lorentzian!;
    expect(compositeCurve("Lorentzian", g.peaks, [2, 0.01], X)).toEqual(compositeCurve("Lorentzian", g.peaks, [2, 0.01], X, undefined, null));
    expect(ka2Of({ ka1_a: 1.5, ka2_a: 1.4 })).toBeNull();
    expect(ka2Of({ ka1_a: 1.5406, ka2_a: 1.5444, ka2_ratio: 7 })?.ratio).toBe(0.5);
    expect(Number.isNaN(ka2Center(400, KA!))).toBe(true); // Bragg's law has no Ka2 there
  });
  it("components sum to the composite, doublet included", () => {
    const g = GOLD.Lorentzian!;
    const c = peakComponents("Lorentzian", g.peaks, [2, 0.01], X, undefined, KA);
    X.forEach((_x, i) => expect(c.baseline[i]! + c.peaks.reduce((s, p) => s + p[i]!, 0)).toBeCloseTo(g.y[i]!, 9));
  });
});

describe("withDensePeaks", () => {
  const rowX = Array.from({ length: 60 }, (_v, i) => 26 + i * 0.1);
  const peaks: CompositePeak[] = [{ center: 28.1, fwhm: 0.15, height: 100 }, { center: 30.2, fwhm: 0.2, height: 40 }];
  const range = { lo: rowX[0]!, hi: rowX[59]! };
  const rows = compositeCurve("Lorentzian", peaks, [1], rowX, range, KA);
  it("carries the composite and each component on the grid, equal to the model there and at the rows", () => {
    const o = withDensePeaks({ datasetId: "d", binding: { yKey: 0, xKey: null }, y: rows }, rowX, "Lorentzian", peaks, [1], range, KA);
    const d = o.dense!;
    expect(d).toBeDefined();
    const again = compositeCurve("Lorentzian", peaks, [1], d.x, range, KA);
    d.y.forEach((v, i) => expect(v).toBe(again[i]));
    rowX.forEach((x, r) => expect(d.y[d.x.indexOf(x)]).toBe(rows[r]));
  });
  it("carries the components with the band entries, in order", () => {
    const parts = [{ label: "peak 1", y: rows, part: "peak" as const }];
    const o = withDensePeaks({ datasetId: "d", binding: { yKey: 0, xKey: null }, y: rows, band: parts }, rowX, "Lorentzian", peaks, [1], range, KA);
    expect(o.dense!.edges).toHaveLength(1);
    expect(o.dense!.edges![0]!.y).toHaveLength(o.dense!.x.length);
  });
});
