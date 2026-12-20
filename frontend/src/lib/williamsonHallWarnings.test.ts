import { describe, expect, it } from "vitest";

import type { WilliamsonHallResult } from "./reductionTypes";
import { wideWidthWarnings, williamsonHallWarnings } from "./williamsonHallWarnings";

const out = (over: Partial<WilliamsonHallResult> = {}): WilliamsonHallResult =>
  ({ grain_size_nm: 40, microstrain: 1e-3, r2: 0.97, plot_x: [], plot_y: [], fit_line: [0, 0], ...over }) as WilliamsonHallResult;
const peaks = (...w: number[]) => w.map((fwhm) => ({ fwhm }));

describe("williamsonHallWarnings", () => {
  it("says nothing about a good fit", () => expect(williamsonHallWarnings(peaks(0.2, 0.3, 0.4), out(), 0.05)).toEqual([]));
  it("says that a fit explaining nothing is one", () =>
    expect(williamsonHallWarnings(peaks(0.2, 0.3, 0.4), out({ r2: 1.3e-6 }), 0)[0]).toMatch(/^R² is below 0.8/));
  it("names two peaks, negative strain, no size and widths below the instrument's", () =>
    expect(williamsonHallWarnings(peaks(0.04, 0.3), out({ microstrain: -1, grain_size_nm: null }), 0.05)).toHaveLength(4));
  it("shows the fit's own count of clamped widths, once, in the single fit and the batch alike", () => {
    const w = williamsonHallWarnings(peaks(0.05, 0.3, 0.4), out({ clamped_peaks: 1, warnings: ["1 of 3 peak widths are not wider than the instrument width and were set to zero width before the fit"] }), 0.06);
    expect(w).toEqual(["1 of 3 peak widths are not wider than the instrument width and were set to zero width before the fit"]);
  });
});

describe("a fitted peak far wider than the others (S19: 1.09 deg among 0.10 to 0.24)", () => {
  const rows = [0.1, 0.12, 0.14, 0.24, 1.09].map((fwhm, i) => ({ fwhm, twoTheta: 40 + 10 * i }));
  it("is named, with how much wider it is, and stays in the list", () => {
    const w = williamsonHallWarnings(rows, out(), 0.05);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/The peak at 80° is 1.09° wide, 8 times the median of the others/);
    expect(rows).toHaveLength(5);
  });
  it("is said in the batch's wording too, without a position when there is none", () => {
    expect(williamsonHallWarnings(rows.map(({ fwhm }) => ({ fwhm })), out(), 0)[0]).toMatch(/^A peak is 1.09° wide/);
  });
  it("is quiet for ordinary spread, two or three peaks, and uniform widths", () => {
    expect(wideWidthWarnings([0.1, 0.2, 0.3, 0.4].map((fwhm) => ({ fwhm })))).toEqual([]);
    expect(wideWidthWarnings([0.1, 1.0].map((fwhm) => ({ fwhm })))).toEqual([]);
    expect(wideWidthWarnings([0.1, 0.1, 0.1, 0.1].map((fwhm) => ({ fwhm })))).toEqual([]);
  });
});
