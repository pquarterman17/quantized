// The model fit's verdict names peaks pushed onto a limit or far from their seed.

import { describe, expect, it } from "vitest";

import type { PeakModelFitResponse } from "../../../lib/api/peaks";
import { modelFitReview, peakList, seedsOf } from "./modelFitReview";

const fit = (peaks: { center: number; fwhm: number }[], bound: string[] = [], success = true) => ({
  success,
  peaks: peaks.map((p) => ({ ...p, height: 1, area: 1 })),
  parameters: peaks.flatMap((_, i) => ["center", "height", "fwhm"].map((f) => ({
    name: `p${i}.${f}`, value: 1, vary: true, at_bound: bound.includes(`p${i}.${f}`), stderr: null, tie: null,
  }))),
}) as unknown as PeakModelFitResponse;

const seeds = [{ center: 24.1, fwhm: 0.13 }, { center: 53.6, fwhm: 0.31 }];

describe("modelFitReview", () => {
  it("is clean when every peak stays on its seed", () => {
    expect(modelFitReview(fit([{ center: 24.11, fwhm: 0.14 }, { center: 53.59, fwhm: 0.3 }]), seeds).peaks).toEqual([]);
  });

  it("names the La2NiO4 failure: a 0.3-wide peak that ended 85 degrees wide on its limit", () => {
    const r = modelFitReview(fit([{ center: 24.11, fwhm: 0.14 }, { center: 60.48, fwhm: 84.99 }], ["p1.fwhm"]), seeds);
    expect(r.peaks).toEqual([2]);
    expect(r.rows[1].map((f) => f.kind).sort()).toEqual(["bound", "moved", "width"]);
    expect(r.rows[1].find((f) => f.kind === "bound")?.text).toMatch(/width ended on its limit/);
  });

  it("names a peak on a centre limit alone, and drops the overlap hint", () => {
    const r = modelFitReview(fit([{ center: 24.1, fwhm: 0.13 }, { center: 53.7, fwhm: 0.3 }], ["p1.center"]), seeds);
    expect(r.peaks).toEqual([2]);
    expect(r.rows[1][0].text).toBe("centre sits on its limit");
  });

  it("reads each peak's start from the table that was sent", () => {
    expect(seedsOf([{ name: "p0.center", value: 5 }, { name: "p0.fwhm", value: 0.2 }], 2)).toEqual([{ center: 5, fwhm: 0.2 }, null]);
    expect(peakList([2, 5])).toBe("peaks 2, 5");
    expect(peakList([7])).toBe("peak 7");
  });
});
