import { describe, expect, it } from "vitest";

import { InkIndex } from "./peakLabelFit";
import { curveAt } from "./peakLabelLive";

describe("InkIndex", () => {
  it("says whether any sample of the drawn curve lies in a box grown by a clearance", () => {
    const ink = new InkIndex([10, 14, 18], [50, 50, 50]);
    expect(ink.hits({ x0: 12, y0: 40, x1: 16, y1: 60 }, 0)).toBe(true);
    expect(ink.hits({ x0: 30, y0: 40, x1: 40, y1: 60 }, 0)).toBe(false);
    expect(ink.hits({ x0: 20, y0: 40, x1: 24, y1: 60 }, 3)).toBe(true); // 18 is within 2 of the box
  });
});

describe("curveAt", () => {
  it("reads the drawn curve at the peak's own X, on a descending axis too", () => {
    expect(curveAt([0, 10, 20], [0, 100, 0], 5)).toBe(50);
    expect(curveAt([20, 10, 0], [0, 100, 0], 15)).toBe(50);
    expect(curveAt([0, 10], [1, 2], 30)).toBeNull();
  });
});
