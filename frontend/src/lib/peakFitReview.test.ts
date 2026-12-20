import { describe, expect, it } from "vitest";

import {
  fitWindows, reviewFit, skipReason, MERGE_FWHM_FRAC, MOVED_FWHM_FRAC, WIDTH_RATIO_MAX,
  withHeight,
} from "./peakFitReview";
import type { FittedPeak } from "./types";

const fit = (center: number, fwhm: number): FittedPeak =>
  ({ center, fwhm, height: 10, bg: 1, eta: null, area: 5, status: "fitted", model: "Lorentzian" });

describe("fitWindows", () => {
  it("is +-3 FWHM for an isolated peak", () => {
    expect(fitWindows([{ center: 10, fwhm: 0.5 }])).toEqual([[8.5, 11.5]]);
  });
  it("cuts at the midpoint to the neighbours, in any input order", () => {
    const w = fitWindows([{ center: 58.09, fwhm: 0.133 }, { center: 57.62, fwhm: 0.265 }]);
    expect(w[0][0]).toBeCloseTo(57.855, 3); // left edge: midpoint to 57.62
    expect(w[1][1]).toBeCloseTo(57.855, 3); // right edge of the other
    expect(w[0][1]).toBeCloseTo(58.09 + 0.399, 3);
  });
  it("never overlaps two windows", () => {
    const peaks = [{ center: 1, fwhm: 2 }, { center: 2, fwhm: 2 }, { center: 2.2, fwhm: 2 }];
    const w = fitWindows(peaks);
    expect(w[0][1]).toBeLessThanOrEqual(w[1][0] + 1e-12);
    expect(w[1][1]).toBeLessThanOrEqual(w[2][0] + 1e-12);
  });
  it("falls back to 1 for a missing width", () => {
    expect(fitWindows([{ center: 0, fwhm: NaN }])).toEqual([[-3, 3]]);
  });
  it("matches calc/peak_windows.fit_windows on the shared vector (tests/test_calc_peak_multifit_bounded.py)", () => {
    // The joint fit's bounds are the Python copy of this rule; both assert the same numbers.
    const w = fitWindows([{ center: 10, fwhm: 0.5 }, { center: 4, fwhm: 1 }, { center: 11, fwhm: NaN }]);
    expect(w.map((r) => r[0])).toEqual([8.5, 1, 10.5]);
    expect(w.map((r) => r[1])).toEqual([10.5, 7, 14]);
  });
});

describe("reviewFit", () => {
  const seeds = [{ center: 10, fwhm: 0.2 }, { center: 20, fwhm: 0.2 }];
  it("passes a clean fit", () => {
    const r = reviewFit(seeds, [fit(10.01, 0.21), fit(20, 0.19)]);
    expect(r.needReview).toBe(0);
    expect(r.rows).toEqual([[], []]);
  });
  it("flags a moved centre and a changed width", () => {
    const r = reviewFit(seeds, [fit(10 + (MOVED_FWHM_FRAC + 0.1) * 0.2, 0.2), fit(20, 0.2 * (WIDTH_RATIO_MAX + 0.5))]);
    expect(r.rows[0].map((f) => f.kind)).toEqual(["moved"]);
    expect(r.rows[1].map((f) => f.kind)).toEqual(["width"]);
    expect(r.needReview).toBe(2);
  });
  it("flags a collapsed width too", () => {
    expect(reviewFit([seeds[0]], [fit(10, 0.2 / (WIDTH_RATIO_MAX + 0.5))]).rows[0][0].kind).toBe("width");
  });
  it("flags two fits on one position as merged, both rows", () => {
    const r = reviewFit([seeds[0], { center: 10.4, fwhm: 0.2 }], [fit(10.2, 0.2), fit(10.2 + 0.5 * MERGE_FWHM_FRAC * 0.2, 0.2)]);
    expect(r.rows[0].map((f) => f.kind)).toContain("merged");
    expect(r.rows[1].map((f) => f.kind)).toContain("merged");
  });
  it("flags window-edge centres and non-convergence from the fit's own report", () => {
    const r = reviewFit(seeds, [fit(10, 0.2), fit(20, 0.2)], { meta: [{ atBound: true }, { converged: false }] });
    expect(r.rows[0].map((f) => f.kind)).toEqual(["bound"]);
    expect(r.rows[1].map((f) => f.kind)).toEqual(["unconverged"]);
  });
  it("applies a joint fit's single converged=false to every row", () => {
    const r = reviewFit(seeds, [fit(10, 0.2), fit(20, 0.2)], { allConverged: false });
    expect(r.needReview).toBe(2);
  });
  it("flags overlapping detected neighbours and keeps skipped peaks in the count", () => {
    const close = [{ center: 10, fwhm: 0.2 }, { center: 10.3, fwhm: 0.2 }];
    const r = reviewFit(close, [fit(10, 0.2), fit(10.3, 0.2)], {
      skipped: [{ index: 2, center: 30, reason: skipReason("center-drift") }],
    });
    expect(r.rows[0].map((f) => f.kind)).toEqual(["overlap"]);
    expect(r.needReview).toBe(3);
    expect(r.skipped[0].reason).toMatch(/left its window/);
  });
  it("makes no seed comparison for an unpaired row", () => {
    expect(reviewFit([null], [fit(10, 5)]).needReview).toBe(0);
  });
});

describe("a doublet fit's width against the detected width", () => {
  const ka = { ka1_a: 1.540598, ka2_a: 1.544426 };
  it("does not flag a width that fell short by the unresolved Kα2 the detection included", () => {
    // 0.47x at 40 deg: the detected 0.21 deg width carries a ~0.11 deg Kα2 shoulder
    const seed = [{ center: 40, fwhm: 0.21 }];
    const f = [fit(40, 0.1)];
    expect(reviewFit(seed, f).rows[0].map((x) => x.kind)).toEqual(["width"]);
    expect(reviewFit(seed, f, { ka }).rows[0]).toEqual([]);
  });
  it("still flags a width that is far off, doublet or not", () => {
    expect(reviewFit([{ center: 40, fwhm: 0.21 }], [fit(40, 0.02)], { ka }).rows[0].map((x) => x.kind)).toEqual(["width"]);
    expect(reviewFit([{ center: 40, fwhm: 0.21 }], [fit(40, 0.9)], { ka }).rows[0].map((x) => x.kind)).toEqual(["width"]);
  });
});

describe("withHeight", () => {
  const of = (...h: number[]) => withHeight(h.map((height) => ({ height }))).map((p) => p.height);
  it("drops only heights that are rounding beside the tallest, dips included", () => {
    expect(of(1200, 3e-11, 0)).toEqual([1200]);
    expect(of(-5, 1e-12)).toEqual([-5]);
    expect(of(1e7, 1)).toEqual([1e7, 1]); // a weak film beside its substrate stays
    expect(of(0, 0)).toEqual([]);
  });
});
