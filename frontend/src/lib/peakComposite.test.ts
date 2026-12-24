// Golden values from calc/peak_multifit.py::_composite_eval (two peaks + a linear background).
import { describe, expect, it } from "vitest";

import { bgOf, compositeCurve, isCompositeModel, polyAt } from "./peakComposite";
import { sanitizePeakTable, serializePeakTable } from "./peakTable";
import { peakTableFromFit, peakTableToFitResult, withPeakManualEdit } from "./peakTableFit";
import { analysisPeakTableCsv } from "./analysisPeakTable";
import { renderLabelTemplate } from "./peakLabels";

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

describe("bgOf", () => {
  // Raw-x coefficients of (x - 2900)^6 need ~6e20 of cancellation; the centred ones do not.
  const raw = [2900 ** 6, -6 * 2900 ** 5, 15 * 2900 ** 4, -20 * 2900 ** 3, 15 * 2900 ** 2, -6 * 2900, 1];
  const fit = { bgCoeffs: raw, xCenter: 2900, xScale: 2, bgCoeffsScaled: [5, 0, 0, 0, 0, 0, 64] };

  it("evaluates a fit's background in the frame it was solved in", () => {
    expect(polyAt(bgOf(fit), 2901)).toBeCloseTo(6, 10);
    expect(compositeCurve("Lorentzian", [], bgOf(fit), [2899, 2900])).toEqual([6, 5]);
  });

  it("falls back to the raw-x coefficients of a record without a frame", () => {
    expect(bgOf({ bgCoeffs: [1, 2] })).toEqual([1, 2]);
  });
});

describe("background frame in the saved peak table", () => {
  it("survives save and reopen", () => {
    const peak = { center: 2900, fwhm: 1, height: 5, bg: 1, eta: null, area: 7.85, status: "fitted(global)", model: "Lorentzian" };
    const frame = { xCenter: 2900, xScale: 3, bgCoeffsScaled: [1, 2] };
    const table = peakTableFromFit(
      { peaks: [peak], bgCoeffs: [-1932.3, 0.67], R2: 1, rmse: 0, nPeaks: 1, model: "Lorentzian", ...frame },
      { datasetId: "d", datasetName: "d", method: "simultaneous", bgDegree: 1, linkMode: "None", constrain: false, wavelengthA: null },
    );
    const reopened = sanitizePeakTable(JSON.parse(JSON.stringify(serializePeakTable(table))))!;
    expect(peakTableToFitResult(reopened)).toMatchObject(frame);
  });
});

describe("a window-only area in the saved table", () => {
  const peak = { center: 50, fwhm: 2, height: 100, bg: 0, eta: null, area: 180, status: "fitted", model: "Split Pearson VII", areaWindowed: true };
  const table = () => peakTableFromFit(
    { peaks: [peak], bgCoeffs: [], R2: null, rmse: null, nPeaks: 1, model: "Split Pearson VII" },
    { datasetId: "d", datasetName: "d", method: "independent", bgDegree: 0, linkMode: "None", constrain: false, wavelengthA: null },
  );

  it("survives reopen and is marked in the export and the plot label", () => {
    const reopened = sanitizePeakTable(JSON.parse(JSON.stringify(serializePeakTable(table()))))!;
    expect(peakTableToFitResult(reopened).peaks[0]!.areaWindowed).toBe(true);
    expect(analysisPeakTableCsv(reopened)).toMatch(/area_over[\s\S]*fit window/);
    expect(renderLabelTemplate("{area}", reopened.peaks[0]!, 0, 0)).toBe("180 (window)");
  });

  it("is dropped once the user types an area", () => {
    const t = table();
    expect(withPeakManualEdit(t, t.peaks[0]!.id, { area: 200 }).peaks[0]!.areaWindowed).toBeUndefined();
  });
});
