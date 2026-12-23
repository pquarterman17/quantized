import { describe, expect, it } from "vitest";

import { chiText, durationText } from "./reflWsHeaderText";

const fit = { weighting: "dr" as const, reduced_chi2: 1.2345, reduced_sum_sq_log: null };

describe("the number beside the status chip", () => {
  it("is the fit's reduced chi-squared once fitted, and the starting model's before", () => {
    expect(chiText({ running: false, result: fit, stale: false, startingChi2: 9 })).toMatchObject({ kind: "fitted", text: "reduced χ² 1.2345" });
    expect(chiText({ running: false, result: null, stale: false, startingChi2: 4.5 })).toMatchObject({ kind: "starting", text: "start reduced χ² 4.5" });
  });
  it("is the log misfit for log weighting, and says nothing for a result that is out of date or still running", () => {
    expect(chiText({ running: false, result: { weighting: "log", reduced_chi2: null, reduced_sum_sq_log: 0.02 }, stale: false, startingChi2: null })?.text).toMatch(/Σ\(Δlog₁₀R\)² 0\.02/);
    expect(chiText({ running: false, result: fit, stale: true, startingChi2: null })).toBeNull();
    // out of date: the table's own number, named as such, never the old fit's
    expect(chiText({ running: false, result: fit, stale: true, startingChi2: 1 })).toMatchObject({ kind: "live", text: "reduced χ² 1" });
    expect(chiText({ running: true, result: fit, stale: false, startingChi2: 1 })).toBeNull();
    expect(chiText({ running: false, result: null, stale: false, startingChi2: null })).toBeNull();
    expect(chiText({ running: false, result: null, stale: false, startingChi2: Number.NaN })).toBeNull();
  });
});

describe("a duration in words", () => {
  it("reads in seconds, minutes, or under a second", () => {
    expect([0.2, 45.4, 59.6, 60, 130, 300].map(durationText)).toEqual(["under 1 s", "45 s", "1 min", "1 min", "2 min 10 s", "5 min"]);
    expect(durationText(Number.NaN)).toBe("under 1 s");
  });
});
