import { describe, expect, it } from "vitest";

import { thinnedStep } from "./thinFixedStep";
import { fixedLinearAxisSplits } from "./uplotOpts";

describe("thinnedStep", () => {
  it("keeps a step the panel has room for", () => {
    expect(thinnedStep(0.2, 0.2)).toBe(0.2);
    expect(thinnedStep(0.2, 0.1)).toBe(0.2);
    expect(thinnedStep(2, undefined)).toBe(2);
  });
  it("takes the smallest whole multiple of the decoded step that is at least uPlot's increment", () => {
    expect(thinnedStep(0.2, 0.5)).toBeCloseTo(0.6, 12);
    expect(thinnedStep(2, 5)).toBe(6);
    expect(thinnedStep(2, 6)).toBe(6); // exactly a multiple: no extra thinning
  });
  it("leaves a bad step or increment alone", () => {
    expect(thinnedStep(0, 5)).toBe(0);
    expect(thinnedStep(2, Number.NaN)).toBe(2);
  });
  it("thinned ticks stay on the decoded grid and are fewer", () => {
    const full = fixedLinearAxisSplits(0, 1, 0.2);
    const thin = fixedLinearAxisSplits(0, 1, thinnedStep(0.2, 0.45));
    expect(full).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(thin).toEqual([0, 0.6]);
    for (const t of thin) expect(full.some((f) => Math.abs(f - t) < 1e-9)).toBe(true);
  });
});
