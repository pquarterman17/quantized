// Counting-statistics weights for the joint fit: what a count is, from what the file says.

import { describe, expect, it } from "vitest";

import { multiFitBody, togetherReview } from "./peakFitTogetherReview";
import { countScale, weightingFields } from "./peakWeighting";
import type { MultiFitResult, Peak } from "../../../lib/types";

const OPTS = { model: "Lorentzian", bgDegree: 1, linkMode: "None", constrain: false };

describe("countScale", () => {
  it("raw counts: whole numbers in a counts unit", () => {
    expect(countScale("counts", [3, 10, 2e7], {}).scale).toBe(1);
  });
  it("a rate with a counting time per point: counts = rate x time", () => {
    expect(countScale("cps", [1.2, 3.4], { counting_time: 23.97 }).scale).toBe(23.97);
    expect(countScale("counts/s", [1.2], { time_per_step: 0.5 }).scale).toBe(0.5);
  });
  it("says so, and gives no scale, when the file does not tell", () => {
    expect(countScale("cps", [1.2], {})).toMatchObject({ scale: null });
    expect(countScale("counts", [1.5, 2.25], { counting_time: 2 })).toMatchObject({ scale: null }); // scaled, not counts
    expect(countScale("", [1], { counting_time: 2 }).note).toMatch(/not counts or a rate/);
  });
});

describe("weightingFields", () => {
  it("is empty when off, relative when the scale is unknown", () => {
    expect(weightingFields(false, "counts", [1], {})).toEqual({});
    expect(weightingFields(true, "counts", [1, 2], {})).toEqual({ weighting: "counts", count_scale: 1 });
    expect(weightingFields(true, "cps", [1.5], {})).toEqual({ weighting: "counts" });
  });
});

describe("multiFitBody", () => {
  const peaks = [{ center: 1, fwhm: 0.1, height: 5 }] as unknown as Peak[];
  it("carries the weighting only when chosen", () => {
    const data = { units: ["counts"], metadata: {} };
    expect(multiFitBody([1], [2], peaks, OPTS, null, data, 0, false)).not.toHaveProperty("weighting");
    expect(multiFitBody([1], [2], peaks, OPTS, null, data, 0, true)).toMatchObject({ weighting: "counts", count_scale: 1, bg_degree: 1 });
  });
});

describe("togetherReview names the peaks the fit pushed onto a bound", () => {
  const det = [{ center: 28.9, fwhm: 0.3 }, { center: 35.5, fwhm: 0.3 }] as unknown as Peak[];
  const fit = (atBound: string[][]): MultiFitResult => ({
    peaks: [28.9, 35.5].map((c, i) => ({ center: c, fwhm: 0.3, height: 10, bg: 1, eta: null, area: 3, status: "f", model: "Lorentzian", atBound: atBound[i] })),
    bgCoeffs: [0, 0], R2: 0.99, rmse: 1, nPeaks: 2, model: "Lorentzian", converged: true,
  });
  it("is clean when nothing is on a bound", () => {
    expect(togetherReview(fit([[], []]), det).needReview).toBe(0);
  });
  it("does not tell a joint fit to try Fit all together (the overlap hint)", () => {
    const close = [{ center: 28.9, fwhm: 0.3 }, { center: 29.0, fwhm: 0.3 }] as unknown as Peak[];
    const r = togetherReview({ ...fit([[], []]), peaks: fit([[], []]).peaks.map((p, i) => ({ ...p, center: 28.9 + 0.1 * i })) }, close);
    expect(r.rows.flat().some((f) => f.kind === "overlap")).toBe(false);
  });
  it("flags only the peak that hit one, with the reason in words", () => {
    const r = togetherReview(fit([[], ["height"]]), det);
    expect(r.needReview).toBe(1);
    expect(r.rows[0]).toEqual([]);
    expect(r.rows[1][0]).toMatchObject({ kind: "bound", text: expect.stringMatching(/height fell to about zero/) });
  });
});
