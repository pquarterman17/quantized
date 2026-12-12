import { describe, expect, it } from "vitest";

import { limitRange, phaseLabel, phaseSpans, stepPath } from "./spcChartGeometry";

const sx = (i: number) => i * 10;
const sy = (v: number) => 100 - v;

describe("stepPath", () => {
  it("makes one level per point with vertical risers at the midpoints", () => {
    expect(stepPath([5, 8, 8], sx, sy)).toBe("M0.0,95.0H5.0V92.0H15.0V92.0H20.0");
  });
  it("breaks at a missing point and restarts there", () => {
    expect(stepPath([5, null, 6], sx, sy)).toBe("M0.0,95.0H5.0 M15.0,94.0H20.0");
  });
  it("is empty with nothing finite", () => {
    expect(stepPath([null, null], sx, sy)).toBe("");
  });
});

describe("phases", () => {
  it("groups consecutive labels", () => {
    expect(phaseSpans(["I", "I", "II", "II", "II"])).toEqual([{ phase: "I", from: 0, to: 1 }, { phase: "II", from: 2, to: 4 }]);
    expect(phaseSpans(null)).toEqual([]);
  });
  it("labels match the exported figure's legend wording", () => {
    expect(phaseLabel("I", "baseline")).toBe("Phase I (limits computed)");
    expect(phaseLabel("II", "baseline")).toBe("Phase II (baseline limits applied)");
    expect(phaseLabel("II", "frozen")).toBe("Phase II (frozen limits applied)");
  });
  it("summarises a varying limit as a range", () => {
    expect(limitRange([1, 2, null], String)).toBe("1 to 2");
    expect(limitRange([3, 3], String)).toBe("3");
  });
});
