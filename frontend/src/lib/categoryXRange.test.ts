import { describe, expect, it } from "vitest";
import { categoryPadRange } from "./categoryXRange";
import type uPlot from "uplot";

const u = (xs: (number | null)[]) => ({ data: [xs] }) as unknown as uPlot;

describe("categoryPadRange", () => {
  it("pads half a category step at both ends on autoscale (2, 3 and 8 groups)", () => {
    for (const n of [2, 3, 8]) {
      const xs = Array.from({ length: n * 3 }, (_, i) => Math.floor(i / 3));
      expect(categoryPadRange()(u(xs), 0, n - 1, "x")).toEqual([-0.5, n - 0.5]);
    }
  });
  it("pads a base-1 (Origin text X) axis and a single category", () => {
    expect(categoryPadRange()(u([1, 2, 3]), 1, 3, "x")).toEqual([0.5, 3.5]);
    expect(categoryPadRange()(u([4, 4]), 4, 4, "x")).toEqual([3.5, 4.5]);
  });
  it("leaves a zoom or pan window alone", () => {
    expect(categoryPadRange()(u([0, 1, 2, 3]), 0.4, 1.6, "x")).toEqual([0.4, 1.6]);
  });
  it("ignores blank x cells", () => {
    expect(categoryPadRange()(u([null, 0, 1]), 0, 1, "x")).toEqual([-0.5, 1.5]);
  });
});
