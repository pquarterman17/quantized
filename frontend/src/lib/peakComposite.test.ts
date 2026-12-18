// Golden values from calc/peak_multifit.py::_composite_eval (two peaks + a linear background).
import { describe, expect, it } from "vitest";

import { compositeCurve, isCompositeModel, polyAt } from "./peakComposite";

const X = [9, 10, 10.5, 12, 13.5, 15];
const peaks = (eta: [number, number] | null) => [
  { center: 10, fwhm: 1.2, height: 5, eta: eta?.[0] ?? null },
  { center: 13.5, fwhm: 2, height: 3, eta: eta?.[1] ?? null },
];
const BG = [1, 0.5];
const GOLDEN: [string, [number, number] | null, number[]][] = [
  ["Lorentzian", null, [6.9647058824, 11.2264150943, 9.5008196721, 8.3359209598, 10.8927438541, 9.4940548411]],
  ["Gaussian", null, [6.2290830556, 11.0006158909, 9.3455955398, 7.6329327477, 10.7500000003, 9.1306723114]],
  ["Pseudo-Voigt", [0.3, 0.8], [6.520356936, 11.1812552537, 9.539233092, 7.9900315172, 10.7928231564, 9.3858893761]],
  ["Split Pearson VII", null, [6.7359663239, 11.1278630693, 9.4333082426, 8.0901969544, 10.8020013833, 9.3665647573]],
  ["TCH-pV", null, [6.596894469, 11.1135154926, 9.423207606, 7.9844268538, 10.8213719272, 9.3123635762]],
];

describe("compositeCurve", () => {
  it.each(GOLDEN)("%s matches the backend's composite", (model, eta, golden) => {
    const y = compositeCurve(model, peaks(eta), BG, X);
    golden.forEach((g, i) => expect(y[i]).toBeCloseTo(g, 8));
  });
  it("is null outside the fitted range and where x is not finite", () => {
    expect(compositeCurve("Lorentzian", peaks(null), BG, [8, 10, Number.NaN, 16], { lo: 9, hi: 15 })).toEqual([null, expect.any(Number), null, null]);
  });
  it("evaluates the polynomial lowest order first", () => {
    expect(polyAt([1, 2, 3], 2)).toBe(1 + 4 + 12);
    expect(isCompositeModel("Gaussian")).toBe(true);
    expect(isCompositeModel("Voigt3")).toBe(false);
  });
});
