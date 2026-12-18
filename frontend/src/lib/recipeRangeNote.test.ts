import { describe, expect, it } from "vitest";

import { hiddenRangeNote } from "./recipeRangeNote";
import type { Dataset } from "./types";

const ds = (time: number[]): Dataset => ({ id: "d", name: "d", data: { time, values: time.map((t) => [t]), labels: ["y"], units: [""], metadata: {} } });
const scan = Array.from({ length: 100 }, (_, i) => 0.005 + i * 0.00165); // 0.005 .. 0.17

describe("hiddenRangeNote", () => {
  it("names a fixed X range that hides most of the data", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [0.005, 0.03], yLim: null })).toContain("fixed X range");
  });
  it("is silent when the range leaves most of the data visible, or the axis autoscales", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [0, 0.2], yLim: null })).toBe("");
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: null, yLim: null })).toBe("");
  });
  it("checks the Y range over the plotted channels", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: [0], xLim: null, yLim: [10, 20] })).toContain("fixed Y range");
  });
});
