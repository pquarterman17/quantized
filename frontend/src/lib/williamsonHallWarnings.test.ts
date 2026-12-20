import { describe, expect, it } from "vitest";

import type { WilliamsonHallResult } from "./reductionTypes";
import { williamsonHallWarnings } from "./williamsonHallWarnings";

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
